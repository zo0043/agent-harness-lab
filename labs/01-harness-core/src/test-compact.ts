// test-compact.ts — Offline deterministic verification of head/tail context compaction
import http from "node:http";

const server = http.createServer((_req, res) => {
  res.setHeader("Content-Type", "application/json");
  res.end(
    JSON.stringify({
      choices: [
        {
          message: {
            role: "assistant",
            content: "[mock summary] Goal: complete workspace audit; Done: weather + README read; Pending: write out/summary.md",
          },
          finish_reason: "stop",
        },
      ],
      usage: { prompt_tokens: 500, completion_tokens: 50 },
    }),
  );
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
const addr = server.address();
if (!addr || typeof addr === "string") throw new Error("Failed to bind ephemeral mock port");

process.env.LLM_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;
process.env.LLM_API_KEY = "mock";

const { estimateTokens, compactIfNeeded } = await import("./context.js");

const big = (s: string) => s.repeat(300);
const messages = [
  { role: "system" as const, content: "system prompt" },
  { role: "user" as const, content: "task" },
  { role: "assistant" as const, content: big("step1 ") },
  { role: "tool" as const, tool_call_id: "1", name: "read_file", content: big("data ") },
  { role: "assistant" as const, content: "ok" },
  { role: "tool" as const, tool_call_id: "2", name: "list_dir", content: big("dir ") },
  { role: "assistant" as const, content: "thinking" },
];

const before = estimateTokens(messages);
const { messages: after, summarized } = await compactIfNeeded(messages, 1000, 2);
const afterTokens = estimateTokens(after);

console.log(`[compact:assert] Before tokens≈${before} (threshold=1000)`);
console.log(`[compact:assert] Summarized=${summarized} messages -> Remaining=${after.length} messages, tokens≈${afterTokens}`);
const headOk = after[0].role === "system" && after[1].role === "user";
const noteOk = String((after[2] as { content: string }).content).startsWith("[压缩");
const tailOk = after.length === 5;
console.log(`  ✅ Head preserved (system + user): ${headOk}`);
console.log(`  ✅ Middle folded into summary note: ${noteOk}`);
console.log(`  ✅ Tail window (2 turns) preserved: ${tailOk}`);
server.close();
if (!headOk || !noteOk || !tailOk || summarized !== 3 || afterTokens >= before) {
  console.error("❌ Compaction assertion failed");
  process.exit(1);
}
console.log("✅ Context compaction assertions passed (4/4)\n");
