# Hybrid Retrieval, Honest Evaluation & Inference Economics

> Production AI systems fail silently when evaluation relies on brittle heuristics, confounded iterations, or unmodeled inference bottlenecks. This guide synthesizes Labs `07`, `09`, and `10`.

## 1. Hybrid Retrieval & Token Pricing (`labs/07-rag-eval-pipeline`)

- **Why Cosine Over Bag-of-Tokens Fails**: Uniform weighting charges every token equally, allowing high-frequency filler terms to drown out rare domain concepts.
- **BM25 Pricing Invoice (`explain()`)**: Combining IDF, term-frequency saturation (`k1=1.5`), and length normalization (`b=0.75`) surfaces exact technical symbols and rare identifiers.
- **Reciprocal Rank Fusion (`k=60`)**: Because dense/cosine similarity and BM25 scores are incommensurable, RRF fuses both legs using rank as the universal dimensionless currency (`Σ 1/(k + rank)`).
- **Text-Anchored Golden Sets**: Never store ground truth as mutable line numbers or chunk IDs (`doc#28`). Resolve distinctive text anchors dynamically at evaluation time and exit non-zero on anchor miss so corpus edits can never produce silent `0.00` regressions.
- **Honest Failure Attribution**: On the frozen 72-chunk benchmark corpus (`recall@3=0.38`, `recall@5=0.50`, `recall@10=0.69`, `PASS 4/8`), paraphrase queries with zero surface-form overlap empirically expose the ceiling of lexical retrieval—demonstrating why semantic embeddings and cross-encoder rerankers are necessary in production.

## 2. Single-Variable Attribution Data Flywheel (`labs/09-data-flywheel-gate`)

Iterating on prompts, retrieval configs, and harnesses without experimental controls leads to metric mirages:
1. **Three-Version Anchoring**: Every ledger row pins `prompt_version`, `model_version`, and `harness_commit`.
2. **First-Class `skipped` & Counterfactuals**: Invalidated events transition to `skipped` with explicit `skipped_reason` (excluded from precision denominators), while suppressed actions (`published=false`) are evaluated on the exact same rubric to eliminate survivorship bias.
3. **Single-Variable Gate**: Changing prompt `v1 → v2` with frozen model/harness/gold produces an attributable `propose`. Changing prompt `v2 → v3` simultaneously with golden-set drift flags `attributable=false` and triggers `reject`. Auto-apply is forbidden at the TypeScript type level (`action: 'propose' | 'reject'`).

## 3. Inference Economics & Latency Decomposition (`labs/10-inference-economics`)

- **KV-Cache VRAM**: `2 × layers × kv_heads × head_dim × bytes_per_param`. For a 7B-class FP16 model (`131,072 B/token`), 8 concurrent 8K-token sessions consume **8 GiB** for KV cache alone before model weights.
- **Prefix Cache Hygiene**: Placing dynamic timestamps or request IDs at the start of the system prompt destroys prefix reuse (`8,000` full prefill vs. `500` incremental tokens = `16×` prefill penalty).
- **TTFT vs. TPOT**: Isolate queueing delay from prefill compute via single-request baselines. Quantization and speculative decoding accelerate memory-bandwidth-bound **TPOT**, not queueing- or prefill-bound **TTFT**.
- **Step Amplification**: Multi-turn ReAct loops re-prefill growing history every step; eliminating unnecessary tool turns yields orders-of-magnitude greater cost savings than micro-editing prompt wording.
