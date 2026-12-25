# Lab 01 · Agent Harness Core (From-Scratch TypeScript Runtime)

> Zero-framework Agent Harness implementing the complete control plane: chunked SSE tool-call stream reassembly, JSON Schema validation, default-deny permission gate, append-only JSONL trajectory & crash recovery, head/tail context compaction, and OpenTelemetry GenAI semantic tracing.

## Architecture & Source Map

```text
src/
├── types.ts                # Core domain types: Message, ToolCall, TrajectoryEvent
├── llm.ts                  # OpenAI-compatible client + multi-chunk SSE tool_calls reassembly
├── tools.ts                # Tool registry + JSON Schema validator + workspace path confinement
├── policy.ts               # Permission gate: deny > approve > allow (default: deny)
├── session.ts              # Append-only JSONL trajectory (Single Source of Truth) + state rebuild
├── context.ts              # Token budget estimator + head/tail-preserving middle summarization
├── agent.ts                # Guarded ReAct loop (policy -> tool_intent -> execute -> tool_exec)
├── otel.ts                 # OpenTelemetry GenAI semantic spans (invoke_agent -> chat / execute_tool)
├── test-compact.ts         # Offline deterministic compaction assertions (ephemeral mock endpoint)
├── otel-mock-scenario.ts   # Frozen 6-turn / 8-tool-call mock SSE scenario + span tree contract
├── otel-mock.ts            # Deterministic OTel span tree renderer & snapshot generator
├── otel-assert.ts          # 20 structural & count assertions over the OTel GenAI span tree
└── demo.ts                 # Live endpoint CLI entrypoint (5 runtime modes)
```

## Key Engineering Invariants

1. **Fragmented SSE Tool-Call Reassembly (`src/llm.ts`)**: Streaming providers split `tool_calls[].function.arguments` JSON across arbitrary TCP/SSE frames. The harness buffers deltas per `index` slot and parses JSON only after frame completion, trimming trailing whitespace on tool names emitted by upstream proxies.
2. **Execution-Path Permission Gate (`src/policy.ts`, `src/agent.ts`)**: Policy checks sit directly before tool execution (`deny > approve > allow`). Denied actions write structured `[策略拒绝]` observations back into the message stream rather than throwing fatal exceptions, allowing the model to replan cleanly without blind retries.
3. **Crash Detection via Unpaired `tool_intent` (`src/session.ts`)**: Every approved tool writes `tool_intent` synchronously to JSONL *before* invocation and `tool_exec` *after*. On restart, any `tool_intent` lacking a matching `tool_exec` is classified by mutability: `readonly` tools safely replay; mutating tools inject an `[未知状态]` notice forcing read-only state verification first.
4. **Vendor-Neutral OTel GenAI Span Tree (`src/otel.ts`)**: Emits a single-trace tree (`1 invoke_agent` root covering `6 chat` and `8 execute_tool` child spans in the frozen scenario, capturing `ok=7 / denied=1 / error=0` status distribution).

## Quick Start

### 1. Offline Deterministic Verification (Zero API Key)

Runs both context-compaction assertions (4 checks) and OTel GenAI span-tree contract assertions (20 checks) against ephemeral `127.0.0.1` mock servers:

```bash
cd labs/01-harness-core
npm install
npm run verify
npm run typecheck
```

### 2. Live LLM Endpoint Modes (Optional)

Configure `.env` (see `.env.example`) with any OpenAI-compatible streaming tool-calling endpoint:

```bash
npm run demo            # Normal multi-tool execution
npm run demo:crash      # Simulates exit(137) right after write_file intent; re-run `npm run demo` to recover
npm run demo:reject     # Operator approval rejection path (verifies zero blind retry)
npm run demo:compact    # Low token threshold (600 tokens) to trigger live middle compaction
npm run demo:otel       # Emits OTel GenAI spans to console (set OTEL_EXPORT_OTLP=1 for OTLP/HTTP)
```
