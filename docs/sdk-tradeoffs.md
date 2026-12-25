# Multi-SDK Architectural Trade-offs (Claude vs. OpenAI vs. LangGraph)

> Choosing an Agent SDK is choosing a bundle of pre-made architectural decisions about **who owns the control loop**, **where permission gates live**, and **how execution suspends and resumes**. Verified reproducibly in [`labs/08-sdk-internals-bench`](../labs/08-sdk-internals-bench/).

## 1. Five-Dimension Structural Matrix

All three SDKs execute the identical 3-step task (`read_doc` → policy-denied `delete_temp` → human-approved `publish_note`) against a single pure-function local mock endpoint (`127.0.0.1:8791`):

| Dimension | Claude Agent SDK (`0.3.296`) | OpenAI Agents SDK (`0.20.0`) | LangGraph (`1.4.21`) |
|---|---|---|---|
| **Loop Ownership** | Built into CLI subprocess (`query()` stream) | Built into `run()` runner | Explicit `StateGraph` nodes & conditional edges |
| **Tool Declaration** | Built-in tool marketplace + allow/disallow filters | `tool({ parameters: zod, strict: true })` | `tool(fn, { schema: zod })` + `bindTools()` |
| **Permission & HITL** | Pre-exec `canUseTool` hook; in-callback approval (no framework suspension) | Policy inside `execute`; `needsApproval: true` **truly suspends** `run()` | Policy inside tool; `interrupt()` **truly suspends** graph node |
| **State & Resume** | On-disk JSONL transcript + `resume: session_id` | Serializable `RunState` memory object | Checkpointer (`MemorySaver`/SQLite) + `Command({ resume })` |
| **Observability** | `SDKMessage` async iterator | `Agent` `EventEmitter` hooks | `graph.streamEvents({ version: "v2" })` |

## 2. What Frameworks Give You vs. What They Hide

| Harness Layer | Hand-Rolled (`01-harness-core`) | Framework SDK (`08-sdk-internals-bench`) | Engineering Trade-off |
|---|---|---|---|
| **Control Loop** | Explicit `for` loop + step budget | Hidden in CLI / `run()` / Graph | **Gives**: fast bootstrap. **Hides**: turn-boundary edge cases (`maxTurns`) |
| **Permissions** | Explicit rule table before dispatch | `canUseTool` / `needsApproval` / `interrupt` | **Gives**: built-in HITL primitives. **Hides**: subtle shadowing (`allowedTools` bypassing `canUseTool`) |
| **Persistence** | Synchronous JSONL `appendFileSync` | Async CLI JSONL flush / `RunState` / Checkpointer | **Gives**: turnkey resume. **Hides**: async flush timing and node-replay idempotency requirements (`interrupt()` replays the node from line 1) |

## 3. Selection Heuristic

- **Pick Claude Agent SDK** when building local coding/ops agents that benefit from battle-tested built-in file/bash tools, pre-execution `canUseTool` interception, and file-backed session transcripts.
- **Pick OpenAI Agents SDK** when you need lightweight TypeScript/Python multi-agent handoffs with strict Zod schemas and clean `needsApproval` suspension/serialization across HTTP boundaries.
- **Pick LangGraph** when your workflow requires explicit cyclic/branching state machines, durable DB-backed checkpointers, and deterministic graph-level auditability.
- **Build a Custom Harness (`01-harness-core` + `02-durable-execution`)** when you need strict `SIGKILL` exactly-once external side-effect guarantees, custom multi-upstream failover/retry policies, or zero black-box subprocess overhead.
