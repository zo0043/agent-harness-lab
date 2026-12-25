import http from "node:http";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCorpus } from "./corpus.js";
import { buildUserPrompt, generateAnswer } from "./generator.js";

const here = dirname(fileURLToPath(import.meta.url));
const evalPath = resolve(here, "evaluate.ts");
const readmePath = resolve(here, "..", "README.md");

function runEval(): string {
  const r = spawnSync(process.execPath, ["--import", "tsx", evalPath], { encoding: "utf8" });
  if (r.status !== 0) {
    console.error("❌ evaluate.ts failed:\n" + (r.stdout ?? "") + (r.stderr ?? ""));
    process.exit(1);
  }
  return r.stdout ?? "";
}

async function runRefusalAndCitationChecks(): Promise<void> {
  const chunks = loadCorpus();
  // 1. Empty retrieval -> deterministic immediate refusal (zero LLM call)
  const emptyRes = await generateAnswer("未知问题", []);
  if (!emptyRes.refused || !emptyRes.answer.includes("材料不足")) {
    throw new Error(`Empty-chunk refusal failed: ${JSON.stringify(emptyRes)}`);
  }
  console.log("  ✅ [Refusal-1] Empty retrieval short-circuits to deterministic abstention ('材料不足')");

  // 2. Prompt formatting check: numbered citations [1] (doc / headingPath)
  const prompt = buildUserPrompt("BM25 k1?", chunks.slice(0, 2));
  if (!prompt.includes("[1]（") || !prompt.includes("[2]（")) {
    throw new Error("buildUserPrompt failed to attach [n] doc/headingPath headers");
  }
  console.log("  ✅ [Citation-1] Prompt builder enforces [n] (doc / headingPath) provenance blocks");

  // 3. Offline mock endpoint check for out-of-scope refusal & in-scope cited answer
  const server = http.createServer((req, res) => {
    const bufs: Buffer[] = [];
    req.on("data", (c: Buffer) => bufs.push(c));
    req.on("end", () => {
      const body = JSON.parse(Buffer.concat(bufs).toString("utf8")) as {
        messages: { role: string; content: string }[];
      };
      const sys = body.messages.find((m) => m.role === "system")?.content ?? "";
      const usr = body.messages.find((m) => m.role === "user")?.content ?? "";
      if (!sys.includes("材料不足") || !sys.includes("[n]")) {
        res.writeHead(500).end("System prompt missing citation/abstention contract");
        return;
      }
      const content = usr.includes("苹果的 CEO")
        ? "材料不足：提供的技术语料中不包含苹果公司管理层信息。"
        : "BM25 使用词频饱和抑制高频词噪声 [1]。\n引用：[1] retrieval-notes.md";
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message: { content } }] }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("Mock server failed to bind");
  process.env.LLM_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;
  process.env.LLM_API_KEY = "mock-key";

  try {
    const oos = await generateAnswer("苹果的 CEO 是谁？", chunks.slice(0, 2));
    const inScope = await generateAnswer("BM25 词频饱和？", chunks.slice(0, 2));
    if (!oos.refused) throw new Error("Out-of-scope query was not flagged refused=true");
    if (inScope.refused || !inScope.answer.includes("[1]")) {
      throw new Error("In-scope cited answer failed verification");
    }
    console.log("  ✅ [Refusal-2] Out-of-scope query ('苹果的 CEO 是谁？') enforces abstention (refused=true)");
    console.log("  ✅ [Citation-2] In-scope query preserves inline [n] citation contract (refused=false)");
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
  }
}

async function main() {
  console.log("[07-rag-eval-pipeline] Running corpus integrity, golden-set evaluation, refusal guardrails & determinism gate\n");
  const chunks = loadCorpus();
  const out1 = runEval();
  process.stdout.write(out1);
  const out2 = runEval();

  const h1 = createHash("sha256").update(out1).digest("hex");
  const h2 = createHash("sha256").update(out2).digest("hex");
  if (h1 !== h2) {
    console.error(`❌ Determinism check failed: ${h1} !== ${h2}`);
    process.exit(1);
  }

  const recMatch = /系统平均：recall@3 = ([0-9.]+)\s+recall@5 = ([0-9.]+)\s+recall@10 = ([0-9.]+)/.exec(out1);
  const passMatch = /PASS (\d+\/\d+)/.exec(out1);
  const anchorMatch = /gold 锚点解析：(\d+\/\d+)/.exec(out1);
  if (!recMatch || !passMatch || !anchorMatch) {
    console.error("❌ Failed to parse summary metrics from evaluate.ts output");
    process.exit(1);
  }

  // Verify README single-source-of-truth alignment against live run
  const readme = readFileSync(readmePath, "utf8");
  const expectedMetrics = [
    `${chunks.length} chunks`,
    `recall@3 = ${recMatch[1]}`,
    `recall@5 = ${recMatch[2]}`,
    `recall@10 = ${recMatch[3]}`,
    `PASS ${passMatch[1]}`,
  ];
  const missing = expectedMetrics.filter((m) => !readme.includes(m));
  if (missing.length > 0) {
    console.error(`❌ README metric drift detected! Live metrics missing from README.md: ${missing.join(", ")}`);
    process.exit(1);
  }

  console.log("\n── Offline Generation Guardrail Assertions ──");
  await runRefusalAndCitationChecks();
  console.log(`  ✅ [Sync] README metrics match live evaluation (${chunks.length} chunks, recall@3/5/10=${recMatch[1]}/${recMatch[2]}/${recMatch[3]}, PASS ${passMatch[1]}, anchors ${anchorMatch[1]})`);
  console.log(`  ✅ [Determinism] 2 consecutive evaluation runs byte-identical (sha256=${h1.slice(0, 12)})`);
  console.log("\n✅ RAG evaluation & refusal guardrail suite passed");
}

main();
