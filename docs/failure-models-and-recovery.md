# Distributed Failure Models & Crash Recovery for AI Agents

> Applied distributed systems engineering (WAL, outbox confirmation, checksummed atomic snapshots, and idempotency keys) mapped directly onto multi-step Agent execution. Verified experimentally in [`labs/02-durable-execution`](../labs/02-durable-execution/).

## 1. The Tool Mutability Triad

Not all tool calls fail equally. Recovery logic must classify every tool into one of three mutability classes:

| Class | Examples | Safe to Blind-Replay After Crash? | Recovery Action When State Unknown |
|---|---|---|---|
| **`readonly`** | `read_file`, `list_dir`, `db_select` | **Yes** | Automatically replay |
| **`idempotent`** | `upsert_row(idemKey)`, `PUT /object` | **Yes** (converges by key) | Replay with same `idemKey` |
| **`nonidempotent`** | `send_email`, `post_webhook`, `charge_card` | **Never** | Read-only reconciliation against external ledger (`unknown → confirm`) |

## 2. Dual-Anchor Journal (`intent` → `exec`) & Three Crash Points

Every tool execution writes two synchronous journal records (`appendFileSync`):
1. `intent`: written **before** invoking the external side effect (carries deterministic `idemKey`).
2. `exec`: written **after** external invocation returns.

When a worker dies via real `SIGKILL` (`OOMKilled`, node preemption, hardware fault), three distinct failure boundaries occur:

```mermaid
flowchart LR
    A((Crash A<br/>Pre-Intent)) --> I[Write intent + idemKey]
    I --> B((Crash B<br/>Post-Intent / Pre-Exec))
    B --> E[External At-Least-Once Call]
    E --> C((Crash C<br/>Post-Exec / Pre-Journal))
    C --> X[Write exec Result]
```

| Crash Point | Local Journal State | External World State | Correct Recovery Disposition | What Blind Replay Would Cause |
|---|---|---|---|---|
| **Point A** | No `intent`, no `exec` | Not executed (`0`) | `replay` → executes once (`1`) | Safe (`1`) |
| **Point B** | `intent` present, `exec` missing | Not executed (`0`) | `unknown → confirm` (lookup `idemKey` = miss) → execute (`1`) | Safe (`1`) |
| **Point C** | `intent` present, `exec` missing | **Already executed (`1`)** | `unknown → confirm` (lookup `idemKey` = hit) → `skip` (`1`) | **Duplicate side effect (`2` ❌)** |

## 3. Production Hardening Details Proven in Lab 02

- **No Server-Side Dedup Crutch**: The lab's mock external queue deliberately implements *at-least-once* delivery with zero server-side deduplication so that breaking `confirm` into blind replay immediately fails CI with `side_effects = 2`.
- **Poisoned Checkpoint Defense**: Checkpoints write to a temp file and swap via atomic `rename()`, guarded by a SHA-256 checksum. A torn or corrupted checkpoint falls back automatically to full journal replay.
- **Synchronous I/O Under `SIGKILL`**: Buffered `console.log` and async file streams drop in-flight writes when `SIGKILL` arrives; journal appends use `appendFileSync` with torn-tail-line tolerance on read.
- **Logical Clock Determinism**: Replacing `Date.now()` with monotonic step indices ensures repeated crash-and-resume cycles yield byte-identical canonical JSON recovery reports.
