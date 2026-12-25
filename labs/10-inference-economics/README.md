# Lab 10 · Inference Economics & KV-Cache Capacity Modeling

> Pure-computation capacity planning & latency-attribution model for Agent systems: **KV-cache VRAM sizing**, **prefix-cache prefill savings**, **TTFT (queueing vs. prefill) & TPOT (HBM bandwidth) decomposition**, and **multi-step ReAct loop cost amplification**.

## Four Quantitative Modules (10 Deterministic Assertions + 6-Step Latency Diagnosis)

| Module (`src/`) | Exact Formula / Invariant Verified | Systems Engineering Insight |
|---|---|---|
| **1. KV-Cache VRAM (`kv.ts`)** | `2 × layers × kv_heads × head_dim × bytes` (`32×8×128×2×2 = 131,072 B/tok`; `8K × batch 8 = 8 GiB` KV alone) | Concurrency ceiling is frequently HBM-capacity bound by KV cache before compute saturates |
| **2. Prefix Cache (`cache.ts`)** | Stable prefix re-computes only `500` delta tokens (`16×` prefill reduction vs. `8,000` full recompute when dynamic metadata sits at index 0) | Injecting per-request timestamps or UUIDs at the top of `system` destroys KV prefix reuse |
| **3. Latency Attribution (`latency.ts`)** | Decomposes `TTFT = 3.2s` into `2.2s` queue wait + `1.0s` prefill; models `TPOT` scaling with batch size `B` over HBM bandwidth | Speculative decoding & weight quantization optimize `TPOT`, not `TTFT` queueing/prefill bottlenecks |
| **4. Agent Cost Model (`cost.ts`)** | Asymmetric output pricing (`3–5×` input), cache discounts on prefill only, and quadratic cumulative prefill across multi-turn agent loops | Cutting 2 redundant tool turns saves far more than trimming a few words from the prompt |

> **Scope Note**: Hardware constants (`7B`-class FP16 reference parameters) serve as order-of-magnitude capacity planning fixtures; formulas are exact and verified against hand-calculated expectations.

## Quick Start (100% Offline, Zero API Key)

```bash
cd labs/10-inference-economics
npm install
npm run verify      # 10 quantitative assertions + 6-step latency attribution + 2x byte-identical determinism gate
npm run typecheck
```
