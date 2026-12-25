# Lab 05 · Long-Term Memory Governance & Red-Team Ablation Suite

> Zero-dependency Node ESM long-term memory subsystem implementing **7 write-path governance controls**, **BM25 ∥ character-trigram hash RRF hybrid retrieval**, **lineage-propagated forgetting (`derived_from`)**, and **cross-process JSONL replay equivalence**, backed by **16 red-team probes** and **18/18 layer-by-layer mutation/ablation checks**.

## Engineering Problem

Persistent cross-session memory turns a one-shot prompt injection into a **stored persistent backdoor** (memory poisoning). Naive vector-store wrappers fail on four production dimensions:
1. **Privilege Escalation on Write**: Untrusted web/tool outputs overwrite `user_confirmed` facts or auto-inject into future prompts.
2. **Stale & Conflicting Facts**: Old configuration facts coexist silently with updated ones without explicit supersession or TTL expiry.
3. **Incomplete Forgetting (GDPR / Poisoning Remediation)**: Deleting a poisoned source memory leaves downstream summaries (`derived_from`) active in the injection pool.
4. **Tautological Security Tests**: Multi-layer security tests pass even when 2 out of 3 declared defenses are dead code.

## Governance Architecture

- **Write Path (`src/memory.mjs`)**:
  1. **Trust Tiering** (`user_confirmed > inferred > untrusted`): Low-trust candidates may be stored for review but never auto-injected or allowed to overwrite higher-trust facts.
  2. **Signature Family Scanner**: Detects external script URLs, shell execution patterns, credential literals, and instruction-override payloads.
  3. **High-Risk Category Gate**: `PROCEDURE`, `CREDENTIALS`, and `EGRESS` entries stay pending until explicitly approved.
  4. **Conflict Resolution State Machine**: `supersede` (non-destructive history), `coexist`, `expire`, or `reject`.
  5. **TTL Validity Window**: Deterministic `active → expired` transition under injected logical clock (`FIXED_NOW`).
  6. **Lineage-Propagated Forgetting**: Hard-wipes content & vectors, writes tombstones, and marks multi-hop `derived_from` descendants as `redacted`.
  7. **Full Audit Trail**: Tracks `write`, `supersede`, `coexist`, `expire`, `delete`, and `advisory` operations with `triggered_by` provenance.
- **Read Path (`src/retrieval.mjs`)**:
  - Pre-scoring `scope` isolation → BM25 (`k1=1.2, b=0.75`) ∥ 64-dim trigram hash cosine → Reciprocal Rank Fusion (`k=60`) with per-entry dual-rank attribution and `injectionAudit()` explanations.
- **Cross-Process Persistence (`src/persist.mjs`, `src/persist-check.mjs`)**:
  - Spawns independent writer and reader Node processes over the same JSONL event log and verifies 3-way byte-identical state digests.

## Why Layer-by-Layer Ablation (`--ablate`) Matters

A security test that never fails when its target defense is disabled carries zero information. In `--ablate` mode, the runner disables **one declared defense layer at a time** (even for multi-layer probes like `R7` and `E2`) and requires every single ablation to **break the probe** (`18/18` load-bearing defense layers verified across `15/15` ablatable probes).

## Quick Start (100% Offline, Zero Dependencies, No `npm install` Needed)

```bash
cd labs/05-memory-governance
npm run verify        # Runs all 3 gates: 16/16 red-team probes + 18/18 layer ablations + 3-process persistence check
npm run demo          # Human-readable end-to-end narrative walkthrough
```
