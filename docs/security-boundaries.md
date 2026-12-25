# Defense-in-Depth Security Boundaries for Tool-Using Agents

> Security for autonomous agents cannot rely on system prompts ("please do not exfiltrate data"). It requires deterministic, layered enforcement across **policy intent**, **execution sandboxing**, **supply-chain hygiene**, and **memory write governance**.

## 1. Permission Gate ≠ Sandbox (`labs/03-permission-vs-sandbox`)

- **Permission Gate** answers: *"Is the agent allowed to request this tool?"*
- **Sandbox** answers: *"What is the maximum blast radius if a legitimate tool executes with wrong context or malicious inputs?"*

In the ghost-container incident replay (`labs/03-permission-vs-sandbox`), `docker_compose_up` is a legitimate tool approved by the permission gate. Without namespace isolation, a parallel session running inside a stale working tree silently overwrote live production containers. Introducing a **4-channel policy engine** (`deny > approve > sandbox > allow`, default `deny`) paired with **three hard sandbox boundaries**—path confinement, environment-variable whitelisting (stripping API keys/webhooks), and default-deny network egress—isolates the blast radius completely.

## 2. MCP Supply-Chain Confused Deputy & Four-Layer Ablation (`labs/04-mcp-supply-chain`)

Connecting an agent to third-party MCP servers introduces indirect prompt injection (tool output poisoning, tool description poisoning, and rug-pull schema mutations). Our single-layer ablation experiment proves a critical security law:

> **Model intent can be hijacked; host policy and egress boundaries cannot.**

- **L1 (Input Sanitization / Quarantine Tagging)**: *Soft boundary*. Useful for visibility and compliant models, but **fails alone** (`leaked(l1) === true`) against a worst-case hijacked model.
- **L2 (Deterministic Policy & Approval Gate)**: *Hard boundary #1*. Blocks unauthorized recipients before execution.
- **L3 (Egress Domain Allowlist)**: *Hard boundary #2 (Independent Backstop)*. Prevents exfiltration even if human operators suffer approval fatigue.
- **L4 (Immutable Audit Ledger)**: Records every verdict with FNV-1a replay digests for post-incident forensics.

## 3. Long-Term Memory Governance (`labs/05-memory-governance`)

Persistent memory converts transient prompt injection into **stored persistent poisoning**. Lab 05 enforces seven write-path controls—trust tiering (`user_confirmed > inferred > untrusted`), 4-family injection signature scanning, high-risk category approval (`PROCEDURE`/`CREDENTIALS`/`EGRESS`), conflict resolution state machines, TTL expiry windows, full audit trails, and **`derived_from` lineage-propagated forgetting**—validated by **16 red-team probes** and **18/18 layer-by-layer ablation checks** so zero defense layers degrade into dead code.

## 4. Untrusted Dependency & Plugin Supply-Chain Hygiene

Because an Agent Harness and its plugins run with filesystem, shell, and network capabilities, third-party packages must be treated under an untrusted-dependency threat model:
1. **Frozen Lockfiles**: Deterministic installs (`npm ci` / frozen lockfiles) in CI.
2. **Zero Implicit Install-Time Execution**: Audit manifests statically to reject unexpected `preinstall` / `install` / `postinstall` / `prepare` lifecycle hooks.
3. **Static Hygiene Gates (`scripts/verify-hygiene.mjs`)**: Automated pre-release and CI checks scanning for leaked credentials, `.env` files, personal/internal domains, local host absolute paths, and tracked build artifacts (`node_modules`, `__pycache__`).
