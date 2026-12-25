#!/usr/bin/env node
/**
 * verify-hygiene.mjs — Static security, supply-chain & repository hygiene gate
 *
 * Checks:
 *   1. No forbidden secret/credential files (.env, *.pem, *.key, *.credentials*)
 *   2. No live API key patterns, personal/private domains, private repo references, or host absolute paths
 *   3. No unauthorized install-time lifecycle hooks (preinstall/install/postinstall/prepare) in package.json
 *   4. No tracked node_modules, __pycache__, *.pyc, ephemeral runtime artifacts, or oversized blobs (>2 MB)
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const IGNORE_DIRS = new Set([".git", "node_modules", ".state", ".claude-home", "out", "__pycache__", "corpus", "trajectories"]);

const FORBIDDEN_FILENAMES = [
  /^\.env$/,
  /^\.env\.(?!example$).+/,
  /\.pem$/i,
  /\.key$/i,
  /\.credentials/i,
];

const FORBIDDEN_CONTENT_PATTERNS = [
  { name: "OpenAI/Provider live API key", re: /\bsk-(?!demo-|your-|yo\.\.\.)[A-Za-z0-9_-]{20,}\b/ },
  { name: "GitHub OAuth/PAT token", re: /\b(?:gho|ghp|ghu|ghs)_[A-Za-z0-9]{20,}\b/ },
  { name: "AWS access key", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "Personal domain reference", re: /zero43\.top/i },
  { name: "Private repository reference", re: /\b(?:dsh-plugins|dsh-urnet|dsh-invest|urnet-residential-pool|personal-workbench)\b/i },
  { name: "Internal legacy project name", re: /\bFinHot\b/ },
  { name: "Local host absolute path", re: /(?:\/Users\/[A-Za-z0-9._-]+|\/home\/[A-Za-z0-9._-]+)/ },
  { name: "Legacy course/review jargon", re: /(?:§S\d+|U-23|U-24|R3-1|t9 评审|A⑤|Magic Context|handoff\.md|notes\/(?:rag|agent-harness|mcp|sandbox|durable-execution|long-term-memory|api-engineering|data-flywheel|model-basics|observability|knowledge-map|framework-ecosystem|evaluation)\.md)/ },
];

const DANGEROUS_LIFECYCLE_HOOKS = new Set(["preinstall", "install", "postinstall", "prepare"]);

const violations = [];

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = resolve(dir, entry.name);
    const rel = relative(ROOT, full);
    if (entry.isDirectory()) {
      walk(full);
      continue;
    }
    for (const pat of FORBIDDEN_FILENAMES) {
      if (pat.test(entry.name)) {
        violations.push(`[secret-file] Forbidden file present: ${rel}`);
      }
    }
    if (entry.name === "package.json") {
      try {
        const pkg = JSON.parse(readFileSync(full, "utf8"));
        for (const hook of Object.keys(pkg.scripts ?? {})) {
          if (DANGEROUS_LIFECYCLE_HOOKS.has(hook)) {
            violations.push(`[supply-chain] Disallowed lifecycle script "${hook}" in ${rel}`);
          }
        }
      } catch (e) {
        violations.push(`[manifest] Invalid JSON in ${rel}: ${String(e)}`);
      }
    }
    // Skip lockfiles and self-definition file from content regex scan
    if (entry.name === "package-lock.json" || rel === "scripts/verify-hygiene.mjs") continue;
    const st = statSync(full);
    if (st.size > 2 * 1024 * 1024) {
      violations.push(`[size] Oversized file (${(st.size / 1024 / 1024).toFixed(2)} MB): ${rel}`);
      continue;
    }
    // Text scan for UTF-8 source/doc files
    if (/\.(ts|js|mjs|cjs|py|md|json|yml|yaml|sh|example|txt)$/i.test(entry.name)) {
      const text = readFileSync(full, "utf8");
      const lines = text.split("\n");
      lines.forEach((line, idx) => {
        for (const p of FORBIDDEN_CONTENT_PATTERNS) {
          if (p.re.test(line)) {
            violations.push(`[content:${p.name}] ${rel}:${idx + 1} -> ${line.trim().slice(0, 120)}`);
          }
        }
      });
    }
  }
}

walk(ROOT);

// Verify git index doesn't track build/cache artifacts
try {
  const tracked = execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
  for (const f of tracked) {
    if (/(^|\/)(node_modules|__pycache__|\.state|\.claude-home)\//.test(f) || /\.pyc$/.test(f) || /(^|\/)\.env$/.test(f)) {
      violations.push(`[git-tracked] Artifact should not be tracked in git: ${f}`);
    }
  }
} catch {
  // Not yet initialized or empty index; skip tracked check
}

if (violations.length > 0) {
  console.error(`❌ Hygiene & security gate FAILED (${violations.length} violation(s)):\n`);
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}

console.log("✅ Hygiene & security gate PASSED: 0 secret leaks, 0 private references, 0 host paths, 0 disallowed hooks, 0 tracked artifacts.");
