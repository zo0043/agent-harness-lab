# Lab 07 · Zero-Dependency Hybrid RAG & Honest Evaluation Pipeline

> From-scratch TypeScript RAG pipeline with **zero runtime dependencies**: heading-aware markdown chunker → `768`-dim FNV-1a Hash Embedder (brute-force cosine) ∥ **BM25 (`k1=1.5, b=0.75`) with per-token `explain()` pricing invoice** → **Reciprocal Rank Fusion (`k=60`)** → pluggable reranker slot → mandatory inline `[n]` citation & abstention generator → **text-anchored 10-question golden set** with failure-mode attribution.

## Why Self-Contained Frozen Corpus & Text Anchors?

In production RAG evaluation, two silent bugs invalidate offline benchmarks:
1. **Pointer Drift**: Storing ground truth as brittle chunk IDs (`doc.md#28`) silently scores `0.00` whenever corpus documents are edited. This lab resolves ground truth via **distinctive text anchors** at runtime (`16/16` anchors) and fails loudly (`exit 1`) if any anchor breaks.
2. **Documentation-Corpus Coupling**: Evaluating against live mutable README/notes files causes metrics to drift on unrelated doc edits. Here, `corpus/` is an immutable 3-document engineering fixture (`retrieval-notes.md`, `harness-notes.md`, `ops-changelog.md` → **72 chunks**).

## Honest Benchmark Results (Live-Verified by `npm run verify`)

Golden Set: **10 questions** (`8` in-scope retrieval questions + `2` out-of-scope abstention questions).

| Metric | Live Measured Value |
|---|---|
| Corpus Size | `72 chunks` (3 frozen engineering docs) |
| Gold Anchor Resolution | `16/16` hit (fails loudly on drift) |
| `recall@3` | `recall@3 = 0.38` |
| `recall@5` | `recall@5 = 0.50` |
| `recall@10` | `recall@10 = 0.69` |
| Strict Top-10 Pass Rate | `PASS 4/8` (`Q4, Q5, Q6, Q7` pass; `Q1, Q2, Q3, Q8` fail) |
| Offline Refusal & Citation Guardrails | `4/4` assertions passed (empty retrieval + out-of-scope `"材料不足"` + `[n]` citation contract) |

### Error Attribution of the 4 Failed Questions (Why Honest Numbers Matter)
- **Q1 (`k1` saturation)** & **Q2 (`IDF` log derivation)**: One path places the gold chunk inside top-10 (`bm25#8`, `bm25#7`) while uniform-weight hash cosine buries it (`cosine#35`, `cosine#40`), showing why IDF weighting dominates noisy queries.
- **Q8 (Paraphrase Probe: *"系统怎么防止上下文溢出？"*)**: Zero lexical overlap with `"compact / 压缩"` causes both lexical legs to miss (`cosine#14 / bm25#16`)—an empirical proof of why semantic dense embeddings and cross-encoder rerankers exist beyond surface-form retrieval.

## Quick Start

### 1. Offline Verification Suite (Zero API Key)

```bash
cd labs/07-rag-eval-pipeline
npm install
npm run verify          # Live golden-set eval + README sync gate + offline refusal/citation tests + 2x determinism check
npm run demo:retrieval  # Cosine-only retrieval walkthrough
npm run demo:bm25       # Cosine vs. BM25 side-by-side + explain() token pricing invoice
npm run typecheck
```

### 2. Live End-to-End Generation (Optional)

Requires `.env` with any OpenAI-compatible `/chat/completions` endpoint:

```bash
npm run demo:rag
```
