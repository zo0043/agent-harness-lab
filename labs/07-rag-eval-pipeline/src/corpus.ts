import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { splitMarkdown } from "./chunker.js";
import type { Chunk } from "./types.js";

const here = dirname(fileURLToPath(import.meta.url)); // labs/07-rag-eval-pipeline/src
const corpusDir = resolve(here, "..", "corpus");

const DOCS = [
  { name: "retrieval-notes.md", path: resolve(corpusDir, "retrieval-notes.md") },
  { name: "harness-notes.md", path: resolve(corpusDir, "harness-notes.md") },
  { name: "ops-changelog.md", path: resolve(corpusDir, "ops-changelog.md") },
];

export function loadCorpus(): Chunk[] {
  const chunks: Chunk[] = [];
  for (const d of DOCS) {
    const source = readFileSync(d.path, "utf8");
    chunks.push(...splitMarkdown(d.name, source));
  }
  return chunks;
}
