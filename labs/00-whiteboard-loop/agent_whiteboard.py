#!/usr/bin/env python3
"""
agent_whiteboard.py — Minimal Agent Harness in Pure Python Stdlib
1:1 architectural blueprint of 01-harness-core:
  1. ReAct control loop with explicit step budget
  2. Tool registry + required-argument schema validation + workspace path confinement
  3. Default-deny permission gate (deny > approve > allow) on the execution path
  4. Append-only JSONL trajectory as Single Source of Truth (intent -> exec crash recovery)

Usage:
  python3 agent_whiteboard.py --selftest   # Offline deterministic self-test (zero API key)
  LLM_BASE_URL=... LLM_API_KEY=... python3 agent_whiteboard.py   # Live endpoint run
"""
import http.server
import json
import os
import sys
import tempfile
import threading
import urllib.request

ROOT = os.path.abspath(
    os.environ.get(
        "WHITEBOARD_WORKSPACE",
        os.path.join(os.path.dirname(__file__), "..", "01-harness-core", "workspace"),
    )
)


# ---------- 1. Model Invocation (OpenAI-compatible /chat/completions) ----------
def llm(messages, tools=None):
    base = os.environ["LLM_BASE_URL"].rstrip("/")
    key = os.environ["LLM_API_KEY"]
    model = os.environ.get("LLM_MODEL", "gpt-4.1-mini")
    body = json.dumps({"model": model, "messages": messages, "tools": tools or []}).encode()
    req = urllib.request.Request(
        base + "/chat/completions",
        data=body,
        headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=120) as r:
        d = json.load(r)
    m = d["choices"][0]["message"]
    return (
        {"role": "assistant", "content": m.get("content"), "tool_calls": m.get("tool_calls")},
        d["choices"][0].get("finish_reason"),
    )


# ---------- 2. Tool Protocol: Registry + Schema Validation + Path Confinement ----------
TOOLS = {}


def tool(name, desc, readonly=False):
    def deco(fn):
        req_args = list(fn.__code__.co_varnames[: fn.__code__.co_argcount])
        TOOLS[name] = {"desc": desc, "readonly": readonly, "fn": fn, "required": req_args}
        return fn

    return deco


def scoped(p, root=None):
    base_root = os.path.abspath(root or ROOT)
    abs_ = os.path.abspath(os.path.join(base_root, str(p)))
    if abs_ != base_root and not abs_.startswith(base_root + os.sep):
        raise ValueError(f"Path escapes workspace boundary: {p}")
    return abs_


@tool("list_dir", "List directory entries inside workspace", readonly=True)
def list_dir(path):
    return json.dumps(sorted(os.listdir(scoped(path))))


@tool("read_file", "Read UTF-8 file inside workspace", readonly=True)
def read_file(path):
    with open(scoped(path), encoding="utf-8") as f:
        return f.read()


@tool("write_file", "Write file inside workspace (mutating, requires approval)")
def write_file(path, content):
    p = scoped(path)
    os.makedirs(os.path.dirname(p) or ROOT, exist_ok=True)
    with open(p, "w", encoding="utf-8") as f:
        f.write(str(content))
    return f"Wrote {path}"


def call_tool(name, args):
    spec = TOOLS.get(name)
    if spec is None:
        raise ValueError(f"Unknown tool: {name}")
    missing = [k for k in spec["required"] if k not in (args or {})]
    if missing:
        raise ValueError(f"Missing required arguments: {missing}")
    return spec["fn"](**(args or {}))


def tool_schemas():
    return [
        {
            "type": "function",
            "function": {
                "name": n,
                "description": s["desc"],
                "parameters": {
                    "type": "object",
                    "properties": {k: {"type": "string"} for k in s["required"]},
                    "required": s["required"],
                },
            },
        }
        for n, s in TOOLS.items()
    ]


# ---------- 3. Permission Gate: deny > approve > allow, default-deny ----------
DENY, APPROVE, ALLOW = {"run_shell"}, {"write_file"}, {"list_dir", "read_file"}


def check_policy(name):
    return "deny" if name in DENY else "approve" if name in APPROVE else "allow" if name in ALLOW else "deny"


# ---------- 4. Trajectory Journal & Crash Recovery (intent without exec = unknown) ----------
def log_append(path, ev):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path, "a", encoding="utf-8") as f:
        f.write(json.dumps(ev, ensure_ascii=False) + "\n")


def rebuild(path):
    with open(path, encoding="utf-8") as f:
        events = [json.loads(line) for line in f if line.strip()]
    init = next(e for e in events if e["kind"] == "init")
    msgs = [{"role": "system", "content": init["system"]}, {"role": "user", "content": init["user"]}]
    done, intents = set(), {}
    for e in events:
        if e["kind"] == "model_response":
            msgs.append(e["assistant"])
        elif e["kind"] == "tool_intent":
            intents[e["id"]] = e
        elif e["kind"] == "tool_exec":
            done.add(e["id"])
            msgs.append({"role": "tool", "tool_call_id": e["id"], "name": e["name"], "content": e["result"]})
    return msgs, [i for i in intents.values() if i["id"] not in done]


def est_tokens(msgs):
    return len(json.dumps(msgs, ensure_ascii=False)) // 4


# ---------- 5. Guarded Agent Loop ----------
def run(user, log_path, max_steps=15, compact_at=12000, auto_approve=False):
    if os.path.exists(log_path):
        msgs, unknown = rebuild(log_path)
        print(f"[recovery] Rebuilt {len(msgs)} messages, {len(unknown)} unknown-state intents")
        for u in unknown:
            if TOOLS.get(u["name"], {}).get("readonly"):
                res = "[recovery-replay] " + call_tool(u["name"], u["args"])
            else:
                res = "[unknown-state] Interrupted between intent and exec; inspect workspace with readonly tools before retrying."
            msgs.append({"role": "tool", "tool_call_id": u["id"], "name": u["name"], "content": res})
            log_append(log_path, {"kind": "tool_exec", "id": u["id"], "name": u["name"], "result": res})
    else:
        system = "Complete the user task step-by-step. Respect denied tools, verify unknown states before retrying, and summarize clearly."
        msgs = [{"role": "system", "content": system}, {"role": "user", "content": user}]
        log_append(log_path, {"kind": "init", "system": system, "user": user})

    for _ in range(1, max_steps + 1):
        if est_tokens(msgs) > compact_at:
            print(f"[budget] ~{est_tokens(msgs)} tokens exceeds threshold ({compact_at}) -> compaction hook")
        r, finish = llm(msgs, tool_schemas())
        msgs.append(r)
        log_append(log_path, {"kind": "model_response", "assistant": r, "finish_reason": finish})
        if not r.get("tool_calls"):
            log_append(log_path, {"kind": "final", "content": r["content"]})
            print("[final] " + (r["content"] or ""))
            return r["content"] or ""
        for tc in r["tool_calls"]:
            name, cid = tc["function"]["name"], tc["id"]
            args = json.loads(tc["function"].get("arguments") or "{}")
            verdict = check_policy(name)
            if verdict == "deny":
                res = "[policy-denied] Operation blocked by execution policy."
            elif verdict == "approve" and not (
                auto_approve or input(f"Approve {name}({json.dumps(args, ensure_ascii=False)})? [y/N] ").lower().startswith("y")
            ):
                res = "[approval-rejected] Operator declined action."
            else:
                log_append(log_path, {"kind": "tool_intent", "id": cid, "name": name, "args": args})
                try:
                    res = call_tool(name, args)
                except Exception as e:
                    res = f"[tool-error] {e}"
            msgs.append({"role": "tool", "tool_call_id": cid, "name": name, "content": res})
            log_append(log_path, {"kind": "tool_exec", "id": cid, "name": name, "result": res})
    raise SystemExit(f"Max step budget ({max_steps}) reached; trajectory persisted for resume.")


# ---------- 6. Offline Deterministic Self-Test (--selftest) ----------
def run_selftest():
    global ROOT
    checks = []

    def expect(label, cond):
        checks.append((label, bool(cond)))
        print(f"  {'✅' if cond else '❌'} {label}")

    print("[00-whiteboard-loop] Running offline deterministic self-test (zero API key)")
    expect("Default-deny policy blocks run_shell and unregistered tools",
           check_policy("run_shell") == "deny" and check_policy("drop_db") == "deny")
    expect("Policy routes readonly -> allow and mutating -> approve",
           check_policy("read_file") == "allow" and check_policy("write_file") == "approve")

    with tempfile.TemporaryDirectory() as tmp:
        ROOT = tmp
        os.makedirs(os.path.join(tmp, "docs"), exist_ok=True)
        with open(os.path.join(tmp, "docs", "note.md"), "w", encoding="utf-8") as f:
            f.write("harness-invariant-ok")

        escaped = False
        try:
            scoped("../../etc/passwd", tmp)
        except ValueError:
            escaped = True
        expect("Workspace path boundary rejects '../' traversal", escaped)

        # Simulate crash right after write_file intent (no tool_exec logged)
        crash_log = os.path.join(tmp, "crash.jsonl")
        log_append(crash_log, {"kind": "init", "system": "sys", "user": "write summary"})
        log_append(crash_log, {"kind": "tool_intent", "id": "c1", "name": "write_file", "args": {"path": "out/a.md", "content": "x"}})
        _, unknown = rebuild(crash_log)
        expect("Crash recovery detects dangling intent without exec", len(unknown) == 1 and unknown[0]["id"] == "c1")

        # Full loop + resume against local mock OpenAI HTTP server
        steps = [
            {"content": None, "tool_calls": [
                {"id": "t1", "type": "function", "function": {"name": "read_file", "arguments": json.dumps({"path": "docs/note.md"})}},
                {"id": "t2", "type": "function", "function": {"name": "run_shell", "arguments": json.dumps({"cmd": "rm -rf /"})}},
            ]},
            {"content": "Verified docs/note.md and respected policy denial.", "tool_calls": None},
        ]
        idx = {"n": 0}

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_POST(self):
                _ = self.rfile.read(int(self.headers.get("Content-Length", "0")))
                msg = steps[min(idx["n"], len(steps) - 1)]
                idx["n"] += 1
                payload = json.dumps({"choices": [{"message": msg, "finish_reason": "tool_calls" if msg["tool_calls"] else "stop"}]}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)

            def log_message(self, *_args):
                pass

        srv = http.server.HTTPServer(("127.0.0.1", 0), Handler)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        os.environ["LLM_BASE_URL"] = f"http://127.0.0.1:{srv.server_port}/v1"
        os.environ["LLM_API_KEY"] = "mock-key"
        loop_log = os.path.join(tmp, "loop.jsonl")
        final = run("Inspect docs/note.md", loop_log, auto_approve=True)
        srv.shutdown()
        msgs_after, unknown_after = rebuild(loop_log)
        denied_recorded = any(m.get("role") == "tool" and "[policy-denied]" in m.get("content", "") for m in msgs_after)
        expect("Mock ReAct loop executes allowed tool and feeds denial back into context",
               "Verified docs/note.md" in final and denied_recorded)
        expect("Completed JSONL trajectory leaves 0 dangling intents", len(unknown_after) == 0)

    failed = [name for name, ok in checks if not ok]
    if failed:
        print(f"❌ Self-test failed ({len(failed)}/{len(checks)})")
        sys.exit(1)
    print(f"✅ Whiteboard harness self-test passed: {len(checks)}/{len(checks)} assertions green")


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        run_selftest()
    elif "--help" in sys.argv or "-h" in sys.argv:
        print(__doc__.strip())
    else:
        traj = os.path.join(os.path.dirname(__file__), ".trajectories", "live.jsonl")
        run("List docs/, read README.md, write a one-line summary to out/summary.md, and report what you did.", traj)
