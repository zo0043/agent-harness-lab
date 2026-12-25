import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const demoPath = new URL("./demo.ts", import.meta.url).pathname;

function runOnce(): { status: number | null; stdout: string } {
  const r = spawnSync(process.execPath, ["--import", "tsx", demoPath], { encoding: "utf8" });
  if (r.stderr) process.stderr.write(r.stderr);
  return { status: r.status, stdout: r.stdout ?? "" };
}

const r1 = runOnce();
process.stdout.write(r1.stdout);
if (r1.status !== 0) process.exit(r1.status ?? 1);

const r2 = runOnce();
if (r2.status !== 0) process.exit(r2.status ?? 1);

const h1 = createHash("sha256").update(r1.stdout).digest("hex");
const h2 = createHash("sha256").update(r2.stdout).digest("hex");
if (h1 !== h2) {
  console.error(`❌ Determinism check failed: run1 sha256=${h1} !== run2 sha256=${h2}`);
  process.exit(1);
}
console.log(`✅ Determinism gate passed: 2 consecutive runs byte-identical (sha256=${h1.slice(0, 12)})`);
