# Lab 03 · Permission Gate ≠ Sandbox (Four-Channel Policy & Incident Replay)

> Deterministic security proof demonstrating why an **Intent Permission Gate** ("Is the agent allowed to call this tool?") cannot substitute for an **Execution Sandbox** ("How large is the blast radius when a legitimate tool runs?").

## Engineering Problem: The "Ghost Container" Postmortem

Consider a parallel coding-agent session started inside a stale workspace directory (`work/pipeline-legacy`) on a shared host:
1. The agent calls `docker_compose_build` and `docker_compose_up`—both are **legitimate, authorized tools** in its development workflow.
2. Under a **Permission-Gate-Only** architecture (`allow / approve / deny`), every call passes policy checks. Yet `docker_compose_up` binds to global container names (`svc-worker`, `svc-api`), silently overwriting live production containers with stale code.

**Core Principle**:
- **Permission Gate** governs *intent* (`tool name + argument predicates`).
- **Sandbox** governs *ambient authority & blast radius* (filesystem root, visible environment variables, container/process namespace, and network egress).

## Architecture

1. **Four-Channel Policy Engine (`src/policy.ts`)**:
   - Channels: `deny`, `approve`, `sandbox`, `allow`
   - Conflict precedence: **`deny > approve > sandbox > allow`** (fallback: `deny`)
   - Parameter-level predicates (e.g., `read_file` is `allow`, but reading `.env` hits `s-deny-sensitive` and resolves to `deny`).
2. **Three-Boundary Sandbox (`src/sandbox.ts`)**:
   - **Path Confinement**: Rejects absolute paths, null bytes, and `../` escapes (`read_file ../../etc/passwd` passes the tool-level `allow` rule, then gets hard-blocked by the sandbox path boundary).
   - **Credential Environment Whitelisting**: Strips `LLM_API_KEY` and `ALERT_WEBHOOK` from visible environment variables (`HOME`, `PATH` only).
   - **Default-Deny Network Egress**: Blocks outbound `net_fetch` exfiltration even if secrets were somehow read into context.
   - **Namespace Isolation**: Routes `docker_compose_up` into an isolated world namespace so container mutations cannot touch host production containers.

## Quick Start (100% Offline, Zero API Key)

```bash
cd labs/03-permission-vs-sandbox
npm install
npm run verify      # 9-step policy flow + 3 sandbox boundaries + A/B incident replay + 3x byte-identical check
npm run typecheck
```
