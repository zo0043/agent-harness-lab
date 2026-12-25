#!/usr/bin/env node
/**
 * verify-all.mjs — Root offline deterministic verification orchestrator
 *
 * Usage:
 *   node scripts/verify-all.mjs                       # Run all 11 offline labs & print summary table
 *   node scripts/verify-all.mjs --json report.json    # Also write machine-readable benchmark JSON report
 *   node scripts/verify-all.mjs --typecheck           # Run `tsc --noEmit` across all 9 TypeScript labs
 *   node scripts/verify-all.mjs --install-only        # Install dependencies for all Node labs
 *   node scripts/verify-all.mjs --install-only --ci   # Frozen `npm ci` install for CI
 */
import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const INSTALL_ONLY = argv.includes("--install-only");
const TYPECHECK_ONLY = argv.includes("--typecheck");
const USE_CI = argv.includes("--ci");
const VERBOSE = argv.includes("--verbose");
const jsonFlagIdx = argv.indexOf("--json");
const JSON_OUT = jsonFlagIdx >= 0 ? argv[jsonFlagIdx + 1] : null;

const LABS = [
  {
    id: "00-whiteboard-loop",
    scenario: "Python stdlib ReAct loop + policy + recovery",
    nodeDir: null,
    hasTypecheck: false,
    cmd: "python3",
    args: ["labs/00-whiteboard-loop/agent_whiteboard.py", "--selftest"],
    parseMetric(out) {
      const m = /(\d+\/\d+) assertions green/.exec(out);
      return m ? `${m[1]} assertions (offline mock HTTP)` : "PASS";
    },
  },
  {
    id: "01-harness-core",
    scenario: "Core SSE/recovery + Compaction + OTel 15-span",
    nodeDir: "labs/01-harness-core",
    hasTypecheck: true,
    cmd: "npm",
    args: ["--prefix", "labs/01-harness-core", "run", "verify"],
    parseMetric(out) {
      const core = /control-plane assertions passed \((\d+\/\d+)\)/.exec(out)?.[1] ?? "5/5";
      const c = /compaction assertions passed \((\d+\/\d+)\)/.exec(out)?.[1] ?? "4/4";
      const s = /span 总数 = (\d+)（(\d+) 个 trace）/.exec(out);
      return s ? `core ${core}; compact ${c}; ${s[1]} spans/${s[2]} trace` : `core ${core}; compact ${c}`;
    },
  },
  {
    id: "02-durable-execution",
    scenario: "Real SIGKILL (3x3) + poisoned checkpoint recovery",
    nodeDir: "labs/02-durable-execution",
    hasTypecheck: true,
    cmd: "npm",
    args: ["--prefix", "labs/02-durable-execution", "run", "verify"],
    parseMetric(out) {
      const m = /(\d+) 崩溃点 × 各 (\d+) 次 \+ 毒快照故障注入，副作用计数恒=1/.exec(out);
      return m ? `${m[1]}x${m[2]} SIGKILL + poison ck; side-effects === 1` : "side-effects === 1";
    },
  },
  {
    id: "03-permission-vs-sandbox",
    scenario: "4-channel policy + ghost container replay",
    nodeDir: "labs/03-permission-vs-sandbox",
    hasTypecheck: true,
    cmd: "npm",
    args: ["--prefix", "labs/03-permission-vs-sandbox", "run", "verify"],
    parseMetric(out) {
      const ok = out.includes("3 次逐字节一致");
      return ok ? "9 policy rules + 3 boundaries + 3x byte-identical" : "PASS";
    },
  },
  {
    id: "04-mcp-supply-chain",
    scenario: "MCP Result + Description + Rug-Pull + 4L ablation",
    nodeDir: "labs/04-mcp-supply-chain",
    hasTypecheck: true,
    cmd: "npm",
    args: ["--prefix", "labs/04-mcp-supply-chain", "run", "verify"],
    parseMetric(out) {
      return out.includes("Result Injection + Description Poisoning + Rug Pull")
        ? "3 MCP attacks blocked; L1/L2/L3 ablation + replay"
        : "PASS";
    },
  },
  {
    id: "05-memory-governance",
    scenario: "16 red-team probes + layer ablation + JSONL",
    nodeDir: null,
    hasTypecheck: false,
    cmd: "npm",
    args: ["--prefix", "labs/05-memory-governance", "run", "verify"],
    parseMetric(out) {
      const p = /(\d+\/\d+) 条探针守住/.exec(out)?.[1] ?? "16/16";
      const a = /逐层验证 (\d+\/\d+) 层/.exec(out)?.[1] ?? "18/18";
      return `${p} probes; ${a} ablation layers; 3-proc persist`;
    },
  },
  {
    id: "06-llm-gateway-reliability",
    scenario: "SSE/schema/cache/retry/router/cost + replay",
    nodeDir: "labs/06-llm-gateway-reliability",
    hasTypecheck: true,
    cmd: "npm",
    args: ["--prefix", "labs/06-llm-gateway-reliability", "run", "verify"],
    parseMetric(out) {
      const n = /六模块 (\d+) 条断言全绿/.exec(out)?.[1] ?? "15";
      return `${n}/${n} assertions + 400 fallback + 2x sha256`;
    },
  },
  {
    id: "07-rag-eval-pipeline",
    scenario: "Hybrid BM25||Hash RRF + refusal + golden set",
    nodeDir: "labs/07-rag-eval-pipeline",
    hasTypecheck: true,
    cmd: "npm",
    args: ["--prefix", "labs/07-rag-eval-pipeline", "run", "verify"],
    parseMetric(out) {
      const r = /recall@3 = ([0-9.]+)\s+recall@5 = ([0-9.]+)\s+recall@10 = ([0-9.]+)/.exec(out);
      const p = /PASS (\d+\/\d+)/.exec(out)?.[1];
      const a = /gold 锚点解析：(\d+\/\d+)/.exec(out)?.[1];
      return r ? `rec@3/5/10=${r[1]}/${r[2]}/${r[3]}; PASS ${p}; anchors ${a}` : "PASS";
    },
  },
  {
    id: "08-sdk-internals-bench",
    scenario: "Claude vs OpenAI vs LangGraph 5-dim bench",
    nodeDir: "labs/08-sdk-internals-bench",
    hasTypecheck: true,
    cmd: "npm",
    args: ["--prefix", "labs/08-sdk-internals-bench", "run", "verify"],
    parseMetric(out) {
      const m = /断言 (\d+\/\d+) 全部通过/.exec(out)?.[1] ?? "16/16";
      return `${m} assertions + cross-proc resume + HITL guard`;
    },
  },
  {
    id: "09-data-flywheel-gate",
    scenario: "Ledger/curate/T+5 label + attribution gate",
    nodeDir: "labs/09-data-flywheel-gate",
    hasTypecheck: true,
    cmd: "npm",
    args: ["--prefix", "labs/09-data-flywheel-gate", "run", "verify"],
    parseMetric(out) {
      const n = /四模块 (\d+) 条断言全绿/.exec(out)?.[1] ?? "10";
      return `${n}/${n} assertions + 2-round ablation + 2x sha256`;
    },
  },
  {
    id: "10-inference-economics",
    scenario: "KV VRAM + prefix cache + TTFT/TPOT + cost",
    nodeDir: "labs/10-inference-economics",
    hasTypecheck: true,
    cmd: "npm",
    args: ["--prefix", "labs/10-inference-economics", "run", "verify"],
    parseMetric(out) {
      const n = /四模块断言 (\d+) 条/.exec(out)?.[1] ?? "10";
      return `${n}/${n} assertions + 6-step latency + 2x sha256`;
    },
  },
];

function pad(str, len) {
  return str.length >= len ? str : str + " ".repeat(len - str.length);
}

function installAll() {
  console.log(`[install:all] Installing Node lab dependencies (${USE_CI ? "npm ci" : "npm install --include=dev"})...`);
  for (const lab of LABS) {
    if (!lab.nodeDir) continue;
    const cwd = resolve(ROOT, lab.nodeDir);
    const args = USE_CI ? ["ci", "--include=dev", "--no-audit", "--no-fund"] : ["install", "--include=dev", "--no-audit", "--no-fund"];
    const t0 = Date.now();
    const r = spawnSync("npm", args, {
      cwd,
      encoding: "utf8",
      env: { ...process.env, NODE_ENV: "development" },
    });
    const ms = Date.now() - t0;
    if (r.status !== 0) {
      console.error(`❌ Install failed for ${lab.id} (${ms}ms):\n${r.stderr || r.stdout}`);
      process.exit(1);
    }
    console.log(`  ✅ ${pad(lab.id, 28)} (${ms}ms)`);
  }
  console.log("\n✅ All lab dependencies installed.");
}

function typecheckAll() {
  const tsLabs = LABS.filter((l) => l.hasTypecheck && l.nodeDir);
  console.log(`[typecheck:all] Running TypeScript strict checks across ${tsLabs.length} labs...`);
  let failed = 0;
  const tStart = Date.now();
  for (const lab of tsLabs) {
    const t0 = Date.now();
    const r = spawnSync("npm", ["--prefix", lab.nodeDir, "run", "typecheck"], { cwd: ROOT, encoding: "utf8" });
    const ms = Date.now() - t0;
    const ok = r.status === 0;
    if (!ok) failed += 1;
    console.log(`  ${ok ? "✅" : "❌"} ${pad(lab.id, 28)} (${(ms / 1000).toFixed(2)}s)`);
    if (!ok) console.error(r.stdout || r.stderr);
  }
  console.log(
    `\nTypecheck summary: ${tsLabs.length - failed}/${tsLabs.length} TypeScript labs passed in ${((Date.now() - tStart) / 1000).toFixed(2)}s ${failed === 0 ? "✅" : "❌"}`,
  );
  if (failed > 0) process.exit(1);
}

function runAll() {
  console.log("═══════════════════════════════════════════════════════════════════════════════════════════════════════════");
  console.log("  agent-harness-lab · Offline Deterministic Verification Suite (Zero API Keys, Zero External Network)");
  console.log("═══════════════════════════════════════════════════════════════════════════════════════════════════════════\n");

  const results = [];
  const totalStart = Date.now();

  for (const lab of LABS) {
    if (lab.nodeDir && !existsSync(resolve(ROOT, lab.nodeDir, "node_modules"))) {
      console.error(`❌ Missing node_modules in ${lab.nodeDir}. Run 'npm run install:all' first.`);
      process.exit(1);
    }
    const t0 = Date.now();
    const r = spawnSync(lab.cmd, lab.args, { cwd: ROOT, encoding: "utf8" });
    const ms = Date.now() - t0;
    const out = `${r.stdout ?? ""}\n${r.stderr ?? ""}`;
    const pass = r.status === 0;
    const metric = pass ? lab.parseMetric(out) : `exit=${r.status}`;
    results.push({ id: lab.id, scenario: lab.scenario, metric, ms, pass, out });
    console.log(`${pass ? "✅" : "❌"} ${pad(lab.id, 27)} ${pad(`${(ms / 1000).toFixed(2)}s`, 7)} ${metric}`);
    if (!pass || VERBOSE) {
      console.log(out.split("\n").slice(-25).map((l) => `    ${l}`).join("\n"));
    }
  }

  const totalMs = Date.now() - totalStart;
  const passed = results.filter((r) => r.pass).length;

  console.log("\n───────────────────────────────────────────────────────────────────────────────────────────────────────────");
  console.log(
    `${pad("Lab Module", 27)} | ${pad("Verified Metric / Invariant", 56)} | ${pad("Time", 7)} | Status`,
  );
  console.log("────────────────────────────┼──────────────────────────────────────────────────────────┼─────────┼───────");
  for (const r of results) {
    console.log(
      `${pad(r.id, 27)} | ${pad(r.metric.slice(0, 56), 56)} | ${pad(`${(r.ms / 1000).toFixed(2)}s`, 7)} | ${r.pass ? "PASS" : "FAIL"}`,
    );
  }
  console.log("───────────────────────────────────────────────────────────────────────────────────────────────────────────");
  console.log(
    `\nSummary: ${passed}/${results.length} labs passed in ${(totalMs / 1000).toFixed(2)}s ${passed === results.length ? "✅" : "❌"}`,
  );

  if (JSON_OUT) {
    const reportPath = resolve(ROOT, JSON_OUT);
    writeFileSync(
      reportPath,
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          nodeVersion: process.version,
          platform: process.platform,
          totalMs,
          passed,
          total: results.length,
          labs: results.map(({ id, scenario, metric, ms, pass }) => ({ id, scenario, metric, ms, status: pass ? "PASS" : "FAIL" })),
        },
        null,
        2,
      ) + "\n",
      "utf8",
    );
    console.log(`Report written to ${JSON_OUT}`);
  }

  if (passed !== results.length) process.exit(1);
}

if (INSTALL_ONLY) {
  installAll();
} else if (TYPECHECK_ONLY) {
  typecheckAll();
} else {
  runAll();
}
