# Contributing to `agent-harness-lab`

Every lab in this repository is a **reproducible, falsifiable systems-engineering benchmark**, not a slide deck or prompt wrapper. Contributions and new labs must adhere to the following engineering contract.

## Engineering Contract for Every Lab

1. **Zero-Key Offline Verification (`npm run verify`)**:
   - The default verification entrypoint must run 100% offline with zero API keys and zero external network calls (use local `127.0.0.1:0` mock servers or deterministic state machines).
   - Optional live LLM endpoints may be exposed under separate scripts (e.g., `demo`, `demo:rag`) using `.env.example`.
2. **Deterministic & Falsifiable**:
   - Avoid `Date.now()`, `Math.random()`, and PIDs in assertion output; use injected logical clocks and seeded PRNGs so consecutive runs are byte-identical.
   - Include negative-path / ablation checks proving that disabling a defense or breaking an invariant fails loudly (`exit 1`).
3. **Strict Type Safety & Hygiene**:
   - TypeScript labs must define `"typecheck": "tsc --noEmit"` and pass under `"strict": true`.
   - Never add `preinstall` / `install` / `postinstall` / `prepare` hooks to lab `package.json` files.
   - Keep `README.md` metrics synced with live execution output.

## Local Pre-PR Checklist

```bash
npm run install:all
npm run verify            # Runs verify:hygiene + all 11 offline labs + typecheck:all
```
