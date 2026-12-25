# Lab 06 · LLM Gateway & Invocation Reliability

> Six-module deterministic testbed proving that **calling an LLM in production is a distributed reliability problem**, not a bare `fetch()` wrapper: SSE stream reassembly & fault frames, structural vs. semantic validation, prompt-cache prefix stability, retry classification, capability-aware fallback routing, and per-model cost attribution.

## Six Reliability Modules & Assertions (15 Assertions + Fault Incident Replay)

| Module (`src/`) | Failure Mode Simulated | Deterministic Assertion |
|---|---|---|
| **1. SSE Stream Reassembly (`sse.ts`)** | `tool_calls` JSON split across frames; abrupt stream cutoff; mid-stream `error` event | Reassembles per-slot JSON cleanly; marks truncated streams `incomplete`; throws typed error on `error` frames |
| **2. Two-Stage Output Validation (`schema.ts`)** | Schema-valid JSON carrying invalid domain values (`city: "北惊"`) | Proves **Schema Valid ≠ Semantically Valid** via separate structural & domain validators |
| **3. Prompt-Cache Prefix Stability (`caching.ts`)** | Prepending dynamic timestamps (`Date.now()`) to system prompt | Stable prefix hits 50% prefill discount on turn 2; dynamic prefix drops cache hit rate to `0%` |
| **4. Retry Classification (`retry.ts`)** | `HTTP 400` contract error vs. `HTTP 500` transient failure vs. budget exhaustion | `400` fails fast (`retried = 0`); `500` recovers via seeded exponential backoff; stops strictly at retry budget |
| **5. Capability-Aware Router (`router.ts`)** | Primary tool-calling provider degraded (`HTTP 400` route mismatch) | Filters by capability matrix (`toolCalling`, `minWindowTokens`), degrades gracefully to healthy fallback `p-fast`, or fails honestly when all candidates fail |
| **6. Per-Model Cost Ledger (`cost.ts`)** | Multi-provider fallback mixes zero-token `400` failures with paid completions | Attributes exact input/output token spend per model (`p-capable: 0`, `p-fast: exact`) |

## Production Extension: [`zo0043/dsh-smart-retry`](https://github.com/zo0043/dsh-smart-retry)

In real multi-upstream LLM gateways, HTTP status codes **collapse**: both permanent `invalid_access_key` and transient `no_available_candidate` frequently return `HTTP 503` or generic `AUTH`/`SERVER` codes. The production DeepSeek Harness plugin **[`dsh-smart-retry`](https://github.com/zo0043/dsh-smart-retry)** extends `src/retry.ts` with four production safeguards:
1. **Response-Body Machine Code Routing**: Parses raw upstream error bodies (`invalid_access_key`, `insufficient_quota` → fast fail; `no_available_candidate`, `upstream_sse_stream_failed` → retry).
2. **Terminal-First Precedence**: Evaluates terminal failure rules before transient wrapper codes so `upstream_error` never masks `invalid_api_key`.
3. **No Replay After Partial Stream Output**: Blocks retries once visible text or tool calls have been emitted in `assistant/attempt` (preventing duplicate side effects after `HTTP 200` mid-stream disconnects).
4. **Strict `Retry-After` Respect**: Aborts step immediately if upstream `Retry-After` exceeds `maxDelayMs` rather than hammering the provider early.

## Quick Start (100% Offline, Zero API Key)

```bash
cd labs/06-llm-gateway-reliability
npm install
npm run verify      # Runs 15 module assertions + 4-step fallback incident + 2x byte-identical determinism gate
npm run typecheck
```
