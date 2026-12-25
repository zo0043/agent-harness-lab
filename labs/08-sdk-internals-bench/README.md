# Lab 08 · Multi-SDK Internals Benchmark (Claude Agent SDK vs. OpenAI Agents SDK vs. LangGraph)

> Differential architectural benchmark running the **exact same 3-step task** (read → policy-denied delete → human-approved publish) across **Claude Agent SDK (`0.3.296`)**, **OpenAI Agents SDK (`0.20.0`)**, and **LangGraph (`1.4.21`)** against a single local dual-format (`Anthropic /v1/messages` + `OpenAI /v1/chat/completions`) pure-function mock endpoint (`127.0.0.1:8791`).

## Why Differential Mock Benchmarking?

Comparing Agent frameworks with live LLMs confounds **model variance** with **framework semantics**. By driving all three SDKs through a deterministic state-machine mock server (`src/mock-model.ts`), we isolate the five structural runtime decisions every framework makes for you—and hides from you:

| Dimension | Claude Agent SDK | OpenAI Agents SDK | LangGraph |
|---|---|---|---|
| **1. Loop Ownership** | Built into spawned CLI subprocess (`query()` yields `AsyncGenerator<SDKMessage>`) | Built into `run(agent, input)` runner function | Explicit `StateGraph` nodes & conditional edges (no hidden SDK loop) |
| **2. Tool & Schema Wiring** | Built-in tool marketplace (`Read`/`Bash`) + `allowedTools`/`disallowedTools` filtering | `tool({ parameters: zod, strict: true })` compiled into request | `tool(fn, { schema: zod })` + `model.bindTools()` |
| **3. Permission & HITL Hook** | Pre-execution `canUseTool` callback (blocks `rm` before exec; approval waits in-callback without framework suspension) | No pre-exec gate (policy inside `execute`); `needsApproval: true` **truly suspends** `run()` | No pre-exec gate (policy inside tool); `interrupt()` **truly suspends** node execution |
| **4. State & Resume** | On-disk JSONL transcript (`$CLAUDE_CONFIG_DIR/projects/<cwd-slug>/`); `resume: session_id` | Serializable `RunState` (`state.approve(item)` → `run(agent, state)`) | `MemorySaver` / checkpointer snapshot per `thread_id`; `Command({ resume })` |
| **5. Observability Hook** | `SDKMessage` async iterator stream | `Agent` `EventEmitter` (`agent_tool_start` / `end`) | `graph.streamEvents({ version: "v2" })` (`on_chat_model_*` / `on_tool_*`) |

Full line-by-line code evidence and official SDK doc citations: [`docs/sdk-comparison.md`](docs/sdk-comparison.md).

## Production Pitfalls Uncovered During Implementation

1. **Claude `permissionMode: "default"` Must Be Explicit**: Omitting it in non-interactive `query()` defaults to bypass mode where `canUseTool` is never invoked. Furthermore, adding a bare tool name to `allowedTools` shadows `canUseTool` completely.
2. **Claude Session JSONL Slug & Async Flush**: Directory slug maps `<cwd>` by replacing every `/` with `-` (e.g., `/workspace/08-sdk-internals-bench` → `-workspace-08-sdk-internals-bench`; prepending an extra `-` breaks lookup). Session JSONL flushes asynchronously on subprocess exit—verified via a detached session watcher and **cross-process disk resume probe** (`A11`), never trusting in-process memory cache (`A10`).
3. **OpenAI SDK Telemetry Isolation**: Importing `@openai/agents` root barrel unconditionally activates network trace exporters (emitting offline `401` noise) and `ConsoleSpanExporter` stdout pollution; import from `@openai/agents-core` with `OPENAI_AGENTS_DISABLE_TRACING=1`.
4. **LangGraph Node Replay on `interrupt()`**: Resuming via `Command({ resume })` re-executes the node function from the top, requiring idempotent side-effect guards before `interrupt()`.

## Quick Start

### 1. Offline Deterministic Benchmark & Assertions (Zero API Key)

```bash
cd labs/08-sdk-internals-bench
npm install --include=dev
npm run verify          # Runs 3-SDK comparison + cross-process resume probe + A1-A16 assertions + HITL guard
npm run compare         # Prints structured 5-dimension comparison table (byte-identical across runs)
```

### 2. Optional Live Endpoint Suite

Requires an Anthropic `/v1/messages`-compatible endpoint in `.env`:
- `npm run demo`: Verifies 4 live Claude Agent SDK capabilities (agent, subagent delegation with `forwardSubagentText`, `canUseTool` blocking, session resume), exiting `0` on **10 断言 + 1 总体判定** (`src/capabilities.ts`).
