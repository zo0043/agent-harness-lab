# Lab 09 · Agent Data Flywheel & Single-Variable Attribution Gate

> Deterministic closed-loop evaluation pipeline enforcing **scientific attribution discipline** on Agent/Prompt iterations: **version-pinned ledger (`prompt_version` / `model_version` / `harness_commit`) → 3-stage curation & deduplication → `T+5` delayed ground-truth labeling → exact precision/F1 metrics → non-auto-applying `propose / reject` decision gate**.

## Engineering Problem

Teams attempting "self-improving Agent data flywheels" routinely fall into three traps:
1. **Confounded Iterations**: Changing prompt `v2 → v3` while simultaneously relabeling or drifting the golden evaluation set makes metric regressions impossible to attribute.
2. **Survivorship Bias**: Evaluating only `published=true` actions while ignoring suppressed (`published=false`) counterfactuals or conflating invalidated events (`skipped`) with negative outcomes.
3. **Unattended Auto-Apply**: Allowing automated prompt rewrites to merge directly into production without a type-level human approval boundary.

## Architecture & Verification (10 Assertions + 2-Round Ablation)

| Stage (`src/`) | Key Invariant Verified |
|---|---|
| **1. Ledger State Machine (`ledger.ts`)** | `pending → labeled \| skipped` (`skipped` is a first-class terminal state with mandatory `skipped_reason`, excluded from metric denominators; `published=false` counterfactuals scored identically) |
| **2. Curation Triad (`curate.ts`)** | Quarantines malformed/poisoned rows with explicit attribution and deduplicates identical `dedupe_key` events |
| **3. Version-Pinned Relabeling (`label.ts`)** | Enforces `T+5` logical-clock window and verifies `model_version` & `harness_commit` remain frozen during prompt-only rounds |
| **4. Exact Signal Metrics (`metrics.ts`)** | Hand-verified `TP / FP / TN / FN` parity; `v1 → v2` demonstrates monotonic `precision↑` and `errors↓` |
| **5. Attribution Decision Gate (`gate.ts`)** | Round 1 (`v1 → v2`, prompt-only) → `action: "propose", attributable: true`; Round 2 (`v2 → v3`, prompt + golden-set drift) → `action: "reject", attributable: false`; `Decision.action` union strictly forbids `"apply"` |

## Quick Start (100% Offline, Zero API Key)

```bash
cd labs/09-data-flywheel-gate
npm install
npm run verify      # 10 module assertions + 2-round attribution ablation + 2x byte-identical determinism gate
npm run typecheck
```
