# Agent Harness Architecture Overview

> **Core Thesis**: The LLM is a stateless reasoning CPU; the **Agent Harness** is the operating system and distributed runtime that supplies I/O protocols, permission boundaries, crash-recoverable state, context memory management, and observability.

## 1. Layered Control Plane

```mermaid
flowchart TB
    U[User / Orchestrator Request] --> L[Control Loop & Step Budget]
    L --> C[Context Manager<br/>Prefix Stability + Head/Tail Compaction]
    C --> G[LLM Gateway Layer<br/>SSE Reassembly / Retry / Fallback / Cost Ledger]
    G --> P[Policy & Approval Gate<br/>deny > approve > sandbox > allow]
    P --> S[Execution Sandbox<br/>Path / Env Whitelist / Egress Deny / Namespace]
    S --> T[Tool Execution & MCP Servers]
    T --> J[(Append-Only JSONL Journal<br/>intent -> exec + Checkpoints)]
    J --> L
    L --> O[OTel GenAI Trace Tree<br/>invoke_agent -> chat / execute_tool]
```

## 2. Five Production Harness Invariants

1. **Errors and Denials Are First-Class Observations, Not Crashes**:
   When a tool violates schema, hits a permission `deny`, or fails mid-execution, the harness records the structured failure into the `tool` message stream and returns control to the loop. Letting the model observe *why* an action failed prevents blind retries and enables safe replanning (`labs/00-whiteboard-loop`, `labs/01-harness-core`).
2. **Append-Only Trajectory as Single Source of Truth**:
   In-memory message arrays are ephemeral caches derived from an append-only JSONL journal. Every model turn, `tool_intent`, `tool_exec`, and compaction event is persisted synchronously so crashes lose zero state transitions (`labs/01-harness-core`, `labs/02-durable-execution`).
3. **Context Rot & Head/Tail Compaction**:
   Unbounded tool outputs degrade attention quality and explode prefill latency quadratically across turns. Production harnesses protect the immutable prefix (`system` + initial user goal) to preserve KV-cache hits, fold middle turns into structured summaries, and retain a recent tail window (`labs/01-harness-core/src/context.ts`, `labs/10-inference-economics`).
4. **Tool Granularity & Single-Threaded Write Discipline**:
   Read-only tools (`read_file`, `grep`, `find`) are safe to fan out in parallel; mutating tools (`write_file`, `edit`, `bash`) must serialize through explicit write ordering or isolated worktrees/namespaces to prevent concurrent sessions from silently overwriting shared state (`labs/03-permission-vs-sandbox`).
5. **Vendor-Neutral Observability (`OTel GenAI`)**:
   One task maps to one distributed trace (`invoke_agent` root span), containing `chat` spans (model, tokens, finish reason) and `execute_tool` spans (tool name, argument digest, `ok / denied / error` status). See `labs/01-harness-core/src/otel.ts`.
