# Lab 00 · Minimal Whiteboard Agent Harness (Pure Python Stdlib)

> **3-minute architectural entry point**: Every core control-plane invariant of an Agent Harness—ReAct loop, schema check, default-deny permission gate, workspace confinement, and `intent → exec` crash recovery—expressed in ~150 lines of zero-dependency Python standard library code.

## Engineering Problem

Most introductory Agent examples hide failure modes behind framework abstractions or reduce an Agent to an unguarded `while True: exec(llm())` loop. In production, even the smallest harness must enforce four structural invariants on the execution path (never just in the system prompt):

1. **Bounded Loop**: Hard `max_steps` ceiling that persists state cleanly rather than looping infinitely or faking completion.
2. **Workspace Confinement**: Path canonicalization (`scoped()`) blocking `../` traversal before any filesystem read/write.
3. **Default-Deny Permission Gate**: Deterministic precedence (`deny > approve > allow`, fallback `deny`), returning denials as structured `tool` observations so the model adapts instead of blind-retrying.
4. **Dual-Anchor Trajectory (`tool_intent` → `tool_exec`)**: Append-only JSONL acts as the Single Source of Truth. If the process dies between `tool_intent` and `tool_exec`, recovery (`rebuild()`) isolates unknown-state mutations instead of blindly re-executing side effects.

## 1:1 Mapping to `01-harness-core` (TypeScript)

| Control Plane Layer | `00-whiteboard-loop` (`agent_whiteboard.py`) | `01-harness-core` (`src/`) |
|---|---|---|
| LLM Transport | Synchronous `urllib.request` JSON | Chunked SSE stream reassembler (`src/llm.ts`) |
| Schema & Boundary | Function arg inspection + `scoped()` | JSON Schema validator + workspace boundary (`src/tools.ts`) |
| Permission Gate | `check_policy()` (`deny > approve > allow`) | Policy rule engine + approval callback (`src/policy.ts`) |
| State & Recovery | `log_append()` + `rebuild()` unknown-state detection | `Session` JSONL + readonly replay / mutating inspection (`src/session.ts`) |
| Context Budget | `est_tokens()` threshold hook | Head/tail preservation + middle LLM summarization (`src/context.ts`) |
| Observability | Trajectory JSONL | OpenTelemetry GenAI 15-span trace tree (`src/otel.ts`) |

## Quick Start

### 1. Offline Deterministic Verification (Zero API Key)

Spins up an ephemeral local mock HTTP server (`127.0.0.1:0`) and verifies policy precedence, path traversal blocking, dangling `tool_intent` crash detection, and a 2-turn ReAct execution loop:

```bash
python3 labs/00-whiteboard-loop/agent_whiteboard.py --selftest
```

### 2. Live LLM Endpoint Run (Optional)

Requires any OpenAI-compatible `/chat/completions` endpoint with tool calling:

```bash
LLM_BASE_URL=https://api.example.com/v1 \
LLM_API_KEY=sk-... \
LLM_MODEL=gpt-4.1-mini \
python3 labs/00-whiteboard-loop/agent_whiteboard.py
```
