# Security Policy

## Threat Model

An AI Agent Harness operates with filesystem, shell, and network capabilities. Accordingly, this repository treats both **third-party dependencies** and **external tool outputs (MCP servers, retrieved documents, persistent memory entries)** as untrusted by default.

## Structural Supply-Chain Controls

| Control | Enforcement Point | Automated Gate |
|---|---|---|
| **Frozen Lockfiles** | Every Node lab ships a pinned `package-lock.json` | CI executes `npm ci --include=dev` |
| **No Unauthorized Lifecycle Hooks** | All `package.json` manifests across root & `labs/*` | `scripts/verify-hygiene.mjs` rejects `preinstall`, `install`, `postinstall`, and `prepare` |
| **Zero Secret / Path Leakage** | All source, docs, and git-tracked files | `scripts/verify-hygiene.mjs` blocks `.env`, `*.pem`, `*.key`, live key patterns, and host absolute paths |
| **Zero-Key Offline Default** | All 11 benchmark labs (`00`–`10`) | `npm run verify:all` runs with zero API keys and zero external network egress |
| **Minimal CI Permissions** | `.github/workflows/ci.yml` | Explicit `permissions: { contents: read }` |

## Runtime Defense-in-Depth Labs

- **Permission Gate ≠ Sandbox**: [`labs/03-permission-vs-sandbox`](labs/03-permission-vs-sandbox/) — four-channel policy (`deny > approve > sandbox > allow`) + path/env/egress/namespace boundaries.
- **MCP Supply-Chain Security**: [`labs/04-mcp-supply-chain`](labs/04-mcp-supply-chain/) — L0 tool description admission scan, SHA-256 tool-pinning rug-pull detection, and 4-layer runtime defense ablation.
- **Memory Poisoning Defense**: [`labs/05-memory-governance`](labs/05-memory-governance/) — 7 write-path controls, `derived_from` lineage redaction, and `16/16` red-team probes with `18/18` layer-by-layer ablation verification.

## Reporting a Vulnerability

If you discover a security bug or credential exposure in this repository, please open a GitHub Security Advisory or contact the maintainer directly before public disclosure.
