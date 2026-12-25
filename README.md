# agent-harness-lab

**English** | [简体中文](README.zh-CN.md)

[![CI](https://github.com/zo0043/agent-harness-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/zo0043/agent-harness-lab/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Offline Verified](https://img.shields.io/badge/Offline%20Suite-11%2F11%20Labs%20Zero--Key-brightgreen.svg)](#one-command-offline-verification)

> **Systems engineering labs & deterministic benchmarks for production AI Agent Harnesses.**  
> Models are stateless CPUs; the **Agent Harness** is the operating system and distributed runtime. This repository applies backend distributed-systems engineering—**`SIGKILL` crash recovery & idempotency, capability sandboxing, MCP supply-chain defense, memory write governance, gateway retry/routing, and differential SDK internals**—to 11 reproducible, zero-key verification labs.

---

## Architecture Panorama

```mermaid
flowchart TB
    subgraph L1["1. Control Plane & Observability"]
        W["00-whiteboard-loop<br/>178-line Python Stdlib Loop"]
        H["01-harness-core<br/>SSE / Policy / JSONL / Compaction / OTel"]
        S["08-sdk-internals-bench<br/>Claude vs OpenAI vs LangGraph"]
    end

    subgraph L2["2. Distributed Fault Tolerance & Gateway"]
        D["02-durable-execution<br/>Dual-Anchor Journal + Real SIGKILL"]
        G["06-llm-gateway-reliability<br/>SSE Faults / Retry / Fallback / Cost"]
        I["10-inference-economics<br/>KV VRAM / Prefix Cache / TTFT vs TPOT"]
    end

    subgraph L3["3. Security & Memory Governance"]
        SB["03-permission-vs-sandbox<br/>4-Channel Policy + Namespace Isolation"]
        MCP["04-mcp-supply-chain<br/>Output Poisoning + 4-Layer Ablation"]
        MEM["05-memory-governance<br/>Write Gates + 16 Red-Team Probes"]
    end

    subgraph L4["4. Retrieval, Evaluation & Production Extensions"]
        RAG["07-rag-eval-pipeline<br/>BM25 || Hash RRF + Anchored Eval"]
        FW["09-data-flywheel-gate<br/>Single-Variable Attribution Gate"]
        PROD["Production Companion Repos<br/>dsh-smart-retry · pi-agentic"]
    end

    L1 --> L2
    L2 --> L3
    L3 --> L4
```

---

## Engineering Benchmark Matrix (All Metrics Live-Verified)

Every metric below is produced deterministically offline (zero API keys, zero external network calls) and enforced by `npm run verify:all` in GitHub Actions CI:

| Lab | Production Pain Point | Failure Baseline (Control) | Engineering Solution | Real Verified Result | One-Line Command |
|---|---|---|---|---|---|
| [`00-whiteboard-loop`](labs/00-whiteboard-loop/) | Opaque frameworks hide basic control-plane bugs | Unguarded `while` loop leaks paths & replays crashes blindly | Pure Python stdlib loop: default-deny gate, `scoped()` path check, `intent→exec` rebuild | **`6/6`** assertions green (ephemeral mock HTTP) | `npm run lab:00` |
| [`01-harness-core`](labs/01-harness-core/) | Fragmented SSE tool calls, context rot, blind black-box traces | Broken JSON parses, unbounded context blowup, unverified spans | From-scratch TS Harness: slot SSE reassembly, crash recovery, compaction, OTel GenAI tree | Core **`5/5`**; Compaction **`4/4`**; OTel **`15 spans / 1 trace`** (`ok=7, denied=1`) | `npm run lab:01` |
| [`02-durable-execution`](labs/02-durable-execution/) | `OOM`/`SIGKILL` mid-step duplicates or drops external side effects | Blind replay at Crash Point C sends duplicate messages (`count = 2 ❌`) | `intent→exec` sync journal, checksummed atomic checkpoints, `unknown→confirm` reconciliation | **`3×3` real `SIGKILL`** + **poisoned checkpoint**; side effects **`=== 1`**; `sha256` match | `npm run lab:02` |
| [`03-permission-vs-sandbox`](labs/03-permission-vs-sandbox/) | Authorized tools run in wrong directory & overwrite prod containers | Permission-gate-only allows `docker_compose_up` → prod container overwritten ❌ | 4-channel policy (`deny > approve > sandbox > allow`) + path/env/egress/namespace isolation | **`9`** policy rules + **`3`** boundaries + A/B replay (**`3×`** byte-identical) | `npm run lab:03` |
| [`04-mcp-supply-chain`](labs/04-mcp-supply-chain/) | Untrusted MCP tool outputs, poisoned descriptions, silent V2 rug pulls | No defense & **L1-only** both exfiltrate `revenue=125M` to attacker ❌ | L0 description scan + SHA-256 rug-pull pinning + L1–L4 runtime defense ablation | **3 MCP attack vectors blocked**; L1/L2/L3 single-layer ablation + replay verified | `npm run lab:04` |
| [`05-memory-governance`](labs/05-memory-governance/) | Prompt injection persists across sessions; deleted facts linger in summaries | Untrusted writes auto-inject; `forget()` leaves derived summaries active ❌ | 7 write controls + `derived_from` lineage redaction + BM25 ∥ trigram RRF + JSONL | **`16/16`** red-team probes; **`18/18`** ablation layers load-bearing; **`4/4`** 3-process persist | `npm run lab:05` |
| [`06-llm-gateway-reliability`](labs/06-llm-gateway-reliability/) | Naive `fetch()` retries `400`s, breaks prefix cache, hides cost | Retrying contract `400` wastes budget; dynamic prefix drops cache hit to `0%` | 6-module gateway: SSE faults, schema≠semantic, prefix cache, retry/fallback, cost ledger | **`15/15`** assertions + `400` no-retry fallback incident + **`2×`** byte-identical `sha256` | `npm run lab:06` |
| [`07-rag-eval-pipeline`](labs/07-rag-eval-pipeline/) | Uniform cosine buries rare terms; brittle ID pointers drift silently | Line-number gold pointers silently score `0.00`; lexical misses paraphrases | BM25 `explain()` ∥ 768-dim hash RRF + frozen 72-chunk corpus + text anchors + abstention | `rec@3/5/10 = 0.38 / 0.50 / 0.69` (**`PASS 4/8`**); **`16/16`** anchors; **`4/4`** refusal/citation | `npm run lab:07` |
| [`08-sdk-internals-bench`](labs/08-sdk-internals-bench/) | Framework marketing obscures loop, HITL suspension, and state trade-offs | Live-LLM comparisons confound model variance with SDK semantics | Local dual-format (`Anthropic`+`OpenAI`) pure-function mock driving 3 SDKs on identical task | **`16/16`** assertions + cross-process disk session resume + HITL regression guard | `npm run lab:08` |
| [`09-data-flywheel-gate`](labs/09-data-flywheel-gate/) | Confounded prompt + golden-set edits create false metric regressions | Simultaneous prompt + gold drift misattributed; auto-apply risks prod | Version-pinned ledger (`prompt`/`model`/`harness`), T+5 labeling, `propose/reject` gate | **`10/10`** assertions + 2-round attribution ablation + **`2×`** byte-identical `sha256` | `npm run lab:09` |
| [`10-inference-economics`](labs/10-inference-economics/) | Unmodeled KV-cache OOM & applying TPOT optimizations to TTFT bottlenecks | Speculative decoding fails to fix `2.2s` queueing TTFT; dynamic prefix `16×` prefill | Exact KV-cache VRAM, prefix savings, TTFT/TPOT decomposition, step-amplification cost | **`10/10`** quantitative assertions + 6-step latency diagnosis + **`2×`** byte-identical `sha256` | `npm run lab:10` |

---

## One-Command Offline Verification

**Requirements**: Node.js `>= 20` and Python `>= 3.10`. **No API keys or external network calls required.**

```bash
npm run install:all   # Install dependencies across all Node labs
npm run verify        # Run static security/hygiene gate + all 11 offline labs
```

Real local verification output:

```text
Lab Module                  | Verified Metric / Invariant                              | Time    | Status
────────────────────────────┼──────────────────────────────────────────────────────────┼─────────┼───────
00-whiteboard-loop          | 6/6 assertions (offline mock HTTP)                       | 0.60s   | PASS
01-harness-core             | compact 4/4; 15 spans/1 trace (denied=1 ok=7)            | 0.37s   | PASS
02-durable-execution        | 3x3 SIGKILL; side-effects === 1; sha256 match            | 0.94s   | PASS
03-permission-vs-sandbox    | 9 policy rules + 3 boundaries + 3x byte-identical        | 0.16s   | PASS
04-mcp-supply-chain         | Control leaked -> 4L blocked; L1/L2/L3 ablation + replay | 0.15s   | PASS
05-memory-governance        | 16/16 probes; 18/18 ablation layers; 3-proc persist      | 0.23s   | PASS
06-llm-gateway-reliability  | 15/15 assertions + 400 fallback + 2x sha256              | 0.26s   | PASS
07-rag-eval-pipeline        | rec@3/5/10=0.38/0.50/0.69; PASS 4/8; anchors 16/16       | 0.30s   | PASS
08-sdk-internals-bench      | 16/16 assertions + cross-proc resume + HITL guard        | 3.99s   | PASS
09-data-flywheel-gate       | 10/10 assertions + 2-round ablation + 2x sha256          | 0.27s   | PASS
10-inference-economics      | 10/10 assertions + 6-step latency + 2x sha256            | 0.24s   | PASS

Summary: 11/11 labs passed in 7.52s ✅
```

### Offline Verification vs. Optional Live LLM Runs

| Mode | Scope | API Key Needed? | Purpose |
|---|---|---|---|
| **Offline Deterministic Suite** (`npm run verify:all`) | All 11 labs (`00`–`10`) | **No (Zero Key)** | CI-enforced invariants, fault injection, ablation proofs, cross-process replay |
| **Optional Live Runs** (`demo` / `demo:rag` in Labs `00`, `01`, `07`, `08`) | Real OpenAI / Anthropic endpoints (`.env.example`) | Yes | End-to-end interactive observation against live models |

---

## Architecture & Engineering Docs (`docs/`)

- [`docs/architecture-overview.md`](docs/architecture-overview.md) — Agent Harness layered control plane & five runtime invariants
- [`docs/failure-models-and-recovery.md`](docs/failure-models-and-recovery.md) — Tool mutability triad, dual-anchor WAL, Crash Points A/B/C, poisoned checkpoints
- [`docs/security-boundaries.md`](docs/security-boundaries.md) — Permission gate vs. sandbox, MCP 4-layer ablation, memory red-teaming, supply-chain hygiene
- [`docs/retrieval-and-evaluation.md`](docs/retrieval-and-evaluation.md) — BM25 pricing vs. uniform cosine, anchored golden sets, single-variable flywheel gates, KV/TTFT economics
- [`docs/sdk-tradeoffs.md`](docs/sdk-tradeoffs.md) — Claude Agent SDK vs. OpenAI Agents SDK vs. LangGraph five-dimension trade-off matrix
- [`docs/production-extensions.md`](docs/production-extensions.md) — Production companion systems bridging lab primitives to real deployments

---

## Production Companion Repositories

- **[`zo0043/dsh-smart-retry`](https://github.com/zo0043/dsh-smart-retry)** — Production DeepSeek Harness plugin extending Lab 06 to **response-body-aware LLM retry**: parses collapsed upstream machine codes (`invalid_access_key` vs. `no_available_candidate`), enforces terminal-first precedence, blocks replay after partial stream emission, and respects `Retry-After` ceilings.
- **[`zo0043/pi-agentic`](https://github.com/zo0043/pi-agentic)** — Rust multi-crate self-evolving coding agent (`mini-cc` → 7-crate `evo-agent` workspace) implementing **L0–L4 tiered persistent memory**, **80K/120K dual-threshold compaction**, and parallel/sequential tool execution separation.

---

## Security, Contributing & License

- Security policy & supply-chain controls: [`SECURITY.md`](SECURITY.md)
- New lab engineering contract: [`CONTRIBUTING.md`](CONTRIBUTING.md)
- License: [MIT](LICENSE)
