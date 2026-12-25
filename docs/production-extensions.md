# Production Extensions & Sister Repositories

> The labs in `agent-harness-lab` isolate core runtime invariants into deterministic, zero-key testbeds. The companion open-source repositories below demonstrate how these same systems-engineering principles ship in real production plugins and multi-crate runtimes.

---

## 1. Response-Body-Aware Safe LLM Retry — [`zo0043/dsh-smart-retry`](https://github.com/zo0043/dsh-smart-retry)

*Bridges from [`labs/06-llm-gateway-reliability`](../labs/06-llm-gateway-reliability/) into a production DeepSeek Harness plugin.*

### The Real-World Failure Mode
Standard retry middleware (including naive HTTP-status classifiers) relies solely on coarse provider-agnostic codes (`AUTH`, `SERVER`, `HTTP 503`). When requests traverse multi-upstream aggregation gateways, **HTTP status codes collapse**:
- A permanent `invalid_access_key` and a transient `no_available_candidate` can both surface as `HTTP 503` or `AUTH`.
- Naive retry policies either hammer permanent credential failures until budget exhaustion or prematurely abort recoverable channel congestion.

### Production Engineering Solutions Shipped in `dsh-smart-retry`
1. **Upstream Machine-Code Scanning**: Inspects every `code` and `type` field inside the raw upstream JSON error body (`invalid_access_key`, `insufficient_quota` → fast fail; `no_available_candidate`, `upstream_sse_stream_failed` → retry with jittered backoff).
2. **Terminal-Over-Transient Precedence**: Terminal rules evaluate strictly before transient wrapper codes so a generic `upstream_error` wrapper never masks an underlying `invalid_api_key`.
3. **No Replay After Partial Stream Emission**: Checks persisted `assistant/attempt` state before retrying. If the attempt has already emitted visible text or tool calls (e.g., an `HTTP 200` SSE stream that drops mid-generation), **retry is forbidden** to prevent duplicate outputs and duplicate tool side effects.
4. **Strict `Retry-After` Respect**: If an upstream provider's `Retry-After` header exceeds `maxDelayMs`, the plugin fails fast instead of violating provider backoff contracts.
5. **Waterfall Ownership (`supplement` vs. `exclusive`)**: Integrates cleanly into Cordis waterfall middleware without double-retrying alongside native retry executors, emitting native `llm/retry` / `llm/retry-started` UI telemetry events.

---

## 2. Self-Evolving Rust Coding Agent — [`zo0043/pi-agentic`](https://github.com/zo0043/pi-agentic)

*Extends [`labs/01-harness-core`](../labs/01-harness-core/) and [`labs/05-memory-governance`](../labs/05-memory-governance/) into a compiled Rust multi-crate runtime.*

### Architectural Evolution: Prototype to 7-Crate Workspace
- **Prototype (`mini-cc`)**: Single-package Rust ReAct loop (~12 files) validating Tokio async streaming and tool dispatch.
- **Production Workspace (`evo-agent`)**: Cleanly separated crates (`evo-core`, `evo-ai`, `evo-tools`, `evo-harness`, `evo-tui`, `evo-cli`, `evo-ext-evolution`) enforcing strict boundaries between presentation (Ratatui TUI / CLI), runtime harness, LLM SSE transport, and tool execution.

### Production Patterns Shared with This Lab
- **L0–L4 Tiered Persistent Memory**: Separates immutable behavioral constraints (`L0: meta_rules.md`), compact ≤30-line fact index (`L1: index.md`), verified facts (`L2: facts.md`), reusable standard operating procedures (`L3: sops/`), and historical archive (`L4: archive/`), mirroring the trust-tiered governance model tested in `labs/05-memory-governance`.
- **Dual-Threshold Context Compaction**: Soft threshold (`80K` tokens) and hard ceiling (`120K` tokens) applying ordered pressure relief: tool-output truncation → early-message pruning → historical tool-result folding.
- **Read/Write Concurrency Separation**: Built-in tools declare execution mode explicitly—`read`, `grep`, `find` execute in **Parallel**, while `bash`, `write`, `edit` serialize in **Sequential** mode to preserve workspace integrity.
