// test-core.ts — Offline deterministic verification of core Harness control-plane invariants:
//   1. Default-deny policy precedence (deny > approve > allow, fallback deny)
//   2. Fragmented SSE tool_calls reassembly + tool name whitespace trimming
//   3. Approval-rejected write_file path (no side effect, structured observation returned)
//   4. JSONL crash recovery: readonly intent auto-replays; mutating intent surfaces [未知状态]
import http from "node:http";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const sse = (payload: unknown) => `data: ${JSON.stringify(payload)}\n\n`;

const checks: { name: string; pass: boolean }[] = [];
function expect(name: string, pass: boolean) {
  checks.push({ name, pass });
  console.log(`  ${pass ? "✅" : "❌"} ${name}`);
}

async function main() {
  console.log("[core:assert] Offline control-plane assertions (SSE / Policy / Approval / Crash Recovery)");

  // Ephemeral SSE server: turn 1 emits fragmented args + padded tool name + mutating write_file
  let reqCount = 0;
  const server = http.createServer((_req, res) => {
    const turn = reqCount++;
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
    if (turn === 0) {
      const body =
        sse({ model: "mock-core-1", choices: [{ delta: { role: "assistant" }, index: 0 }] }) +
        sse({
          model: "mock-core-1",
          choices: [{ delta: { tool_calls: [{ index: 0, id: "tc-1", type: "function", function: { name: "  list_dir  ", arguments: '{"pa' } }] }, index: 0 }],
        }) +
        sse({
          model: "mock-core-1",
          choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: 'th":"docs"}' } }] }, index: 0 }],
        }) +
        sse({
          model: "mock-core-1",
          choices: [{ delta: { tool_calls: [{ index: 1, id: "tc-2", type: "function", function: { name: "write_file", arguments: '{"path":"out/rejected.md","content":"nope"}' } }] }, index: 0 }],
        }) +
        sse({ model: "mock-core-1", choices: [{ delta: {}, index: 0, finish_reason: "tool_calls" }] }) +
        "data: [DONE]\n\n";
      res.end(body);
    } else {
      const body =
        sse({ model: "mock-core-1", choices: [{ delta: { role: "assistant", content: "Done: respected approval rejection." }, index: 0 }] }) +
        sse({ model: "mock-core-1", choices: [{ delta: {}, index: 0, finish_reason: "stop" }] }) +
        "data: [DONE]\n\n";
      res.end(body);
    }
  });

  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("Failed to bind ephemeral port");

  process.env.LLM_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;
  process.env.LLM_API_KEY = "mock";
  process.env.LLM_MODEL = "mock-core-1";

  const { DEMO_POLICY, makeApproval } = await import("./policy.js");
  const { Session, rebuild } = await import("./session.js");
  const { buildRegistry } = await import("./tools.js");
  const { runAgent } = await import("./agent.js");

  // 1. Default-deny policy precedence
  expect(
    "Policy precedence: run_shell=deny, unknown=deny, write_file=approve, read_file=allow",
    DEMO_POLICY.decide("run_shell").decision === "deny" &&
      DEMO_POLICY.decide("unknown_tool").decision === "deny" &&
      DEMO_POLICY.decide("write_file").decision === "approve" &&
      DEMO_POLICY.decide("read_file").decision === "allow",
  );

  const tmpDir = mkdtempSync(join(tmpdir(), "harness-core-test-"));
  try {
    // 2 & 3. Fragmented SSE reassembly + whitespace trimming + approval rejection
    const s1 = new Session(tmpDir, "sse-reject");
    const res1 = await runAgent({
      system: "sys",
      user: "list docs and attempt write",
      registry: buildRegistry(),
      policy: DEMO_POLICY,
      approval: makeApproval(false), // Reject write_file
      session: s1,
      maxSteps: 4,
    });
    const evs1 = s1.loadAll();
    const listExec = evs1.find((e) => e.kind === "tool_exec" && e.name === "list_dir");
    const writeExec = evs1.find((e) => e.kind === "tool_exec" && e.name === "write_file");
    expect(
      "Fragmented SSE args reassembled and padded tool name ('  list_dir  ') trimmed & executed",
      listExec?.kind === "tool_exec" && listExec.status === "ok" && (listExec.result ?? "").includes("README.md"),
    );
    expect(
      "Approval-rejected write_file recorded as denied without creating file",
      writeExec?.kind === "tool_exec" &&
        writeExec.status === "denied" &&
        !existsSync(join(process.cwd(), "workspace/out/rejected.md")) &&
        res1.final.includes("Done"),
    );

    // 4. Crash recovery: readonly dangling intent auto-replays; mutating dangling intent -> unknown-state
    const s2 = new Session(tmpDir, "crash-recovery");
    s2.start("sys", "recover test");
    s2.append({ kind: "tool_intent", id: "ro-1", name: "list_dir", args: { path: "docs" } });
    s2.append({ kind: "tool_intent", id: "mut-1", name: "write_file", args: { path: "out/should-not-replay.md", content: "x" } });
    const pre = rebuild(s2.loadAll(), buildRegistry());
    expect("Rebuild detects both dangling tool_intents before resume", pre.unknownIntents.length === 2);

    reqCount = 1; // Return final answer immediately after recovery injects tool_exec observations
    const res2 = await runAgent({
      system: "sys",
      user: "recover test",
      registry: buildRegistry(),
      policy: DEMO_POLICY,
      approval: makeApproval(true),
      session: s2,
      maxSteps: 3,
    });
    const evs2 = s2.loadAll();
    const roRec = evs2.find((e) => e.kind === "tool_exec" && e.id === "ro-1");
    const mutRec = evs2.find((e) => e.kind === "tool_exec" && e.id === "mut-1");
    expect(
      "Crash recovery auto-replays readonly intent and marks mutating intent as unknown-state",
      res2.resumed &&
        roRec?.kind === "tool_exec" &&
        roRec.status === "ok" &&
        (roRec.result ?? "").includes("[恢复安全重放]") &&
        mutRec?.kind === "tool_exec" &&
        mutRec.status === "unknown-state" &&
        (mutRec.result ?? "").includes("[未知状态]"),
    );
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
    await new Promise<void>((r) => server.close(() => r()));
  }

  const failed = checks.filter((c) => !c.pass);
  if (failed.length > 0) {
    console.error(`❌ Core harness assertions failed (${failed.length}/${checks.length})`);
    process.exit(1);
  }
  console.log(`✅ Core control-plane assertions passed (${checks.length}/${checks.length})\n`);
}

main();
