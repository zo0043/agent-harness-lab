# Lab 02 · Durable Execution & Real `SIGKILL` Crash Recovery

> Deterministic, zero-key durable execution engine proving **exactly-once effective external side effects (`count === 1`)** across real child-process `SIGKILL` crashes at three distinct fault-injection boundaries.

## Engineering Problem

When an Agent orchestrates multi-step workflows mixing read-only queries, idempotent database upserts, and **non-idempotent external side effects** (sending messages, triggering webhooks, charging payments), an unexpected `OOM` or `SIGKILL` creates the classic distributed-systems ambiguity:

- **Crash Point A (Before `intent` logged)**: Work has not started; safe to replay.
- **Crash Point B (After `intent` logged, before external execution)**: Journal shows in-flight intent, external world untouched.
- **Crash Point C (After external execution, before `exec` logged locally)**: External side effect **already happened**, but local journal lacks completion proof. Blind replay duplicates the side effect (`count = 2`); blind skip under Point B drops the side effect (`count = 0`).

## Architecture & Fault-Tolerance Mechanisms

| Mechanism | Implementation (`src/`) | Failure Mode Addressed |
|---|---|---|
| **Dual-Anchor Journal (`intent` → `exec`)** | `src/state.ts`, `src/runner.ts` (`appendFileSync` + torn-line tolerance) | Pinpoints exact in-flight uncertainty window on crash |
| **Atomic Checkpoints + SHA-256 Checksum** | `src/state.ts` (`writeJsonAtomic` temp + `rename`, corrupted snapshot fallback) | Prevents half-written ("poisoned") snapshots from bricking recovery |
| **Tool Mutability Triad** | `src/types.ts`, `src/plan.ts` (`readonly` / `idempotent` / `nonidempotent`) | Avoids unnecessary external reconciliation for safe-to-replay steps |
| **Outbox / Idempotency Key Confirmation** | `src/recover.ts`, `src/external.ts` (`unknown → confirm` via intent key lookup) | Resolves Point B vs. Point C ambiguity against an at-least-once external service (which intentionally performs **zero server-side dedup** so blind replay immediately fails with `count = 2`) |
| **Logical Clock Determinism** | Step sequence & ledger index (`msg-0001`), zero `Date.now()` / PID | Recovery reports across repeated `SIGKILL` runs produce identical SHA-256 digests |

## Quick Start (100% Offline, Zero API Key)

```bash
cd labs/02-durable-execution
npm install
npm run verify      # Full 3 crash points × 3 runs SIGKILL matrix + decision-tree self-check
npm run demo:one    # Single-run detailed trace for Crash Point B
npm run typecheck
```

### Verification Criteria (`exit 0`)
1. **Decision-Table Self-Test**: Exhaustively verifies all synthetic journal state branches (`replay` / `skip` / `confirm`).
2. **Real `SIGKILL` Termination**: Child worker must genuinely die via `process.kill(process.pid, 'SIGKILL')` (`signal=SIGKILL` or `exit=137`).
3. **Side-Effect Invariant**: External message ledger delivery count equals **`1`** across all 9 crash-and-resume cycles (`3 points × 3 runs`).
4. **Byte-Identical Recovery**: Canonical JSON recovery reports across all 3 runs per crash point share identical SHA-256 hashes.
