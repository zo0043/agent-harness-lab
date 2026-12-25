#!/usr/bin/env bash
# compare-assert.sh — Cross-platform (Linux + macOS) orchestrator for SDK 5-dimension assertions
#
#   Stage 1: ./node_modules/.bin/tsx src/compare.ts
#            Runs Claude Agent SDK, OpenAI Agents SDK, and LangGraph against local 127.0.0.1:8791 mock
#   Stage 2: Detached session watcher (setsid on Linux / python3 os.setsid() fallback on macOS)
#            1) Bounded wait for Claude session JSONL flush (<=240s)
#            2) Cross-process disk resume probe (src/sdks/resume-probe.ts)
#            3) Assertion engine A1-A16 + HITL attribution regression guard (src/compare-assert.ts)
#   Stage 3: Poll watcher result file in bash and forward stdout + exit code
set -uo pipefail
cd "$(dirname "$0")/.."
ROOT=$(pwd)
BIN_TSX=./node_modules/.bin/tsx
RESULT=.assert-watcher-result
WATCH_LOG=.assert-watcher.log
rm -f "$RESULT" "$WATCH_LOG"

run_detached_session() {
  if command -v setsid >/dev/null 2>&1; then
    setsid "$@"
  else
    python3 -c 'import os, sys; os.setsid(); os.execvp(sys.argv[1], sys.argv[1:])' "$@"
  fi
}

echo "══ 08-sdk-internals-bench · Three-SDK Offline Comparison & Assertions (compare:assert) ══"
echo "── Stage 1: Running 3-SDK deterministic comparison ──"
if ! "$BIN_TSX" src/compare.ts; then
  echo "[Stage 1 failed] compare exited non-zero" >&2
  exit 1
fi

SID=$(node --input-type=module -e 'import fs from "node:fs"; console.log(JSON.parse(fs.readFileSync("./.compare-trace.json","utf8")).traces[0].extra.sessionId)' 2>/dev/null || true)
if [ -z "${SID:-}" ]; then
  echo "[Stage 2 failed] Could not read sessionId from .compare-trace.json" >&2
  exit 1
fi

proj=".claude-home/projects/$(pwd | tr '/' '-')"
file="$proj/$SID.jsonl"

# ── Stage 2: Detached session watcher ──
run_detached_session bash -c '
  set -u
  cd "$1"
  file="$2"; sid="$3"; result="$4"; log="$5"; bin="$6"
  waited=0; found=0
  while [ $waited -lt 240 ]; do
    if [ -f "$file" ]; then found=1; break; fi
    sleep 1
    waited=$((waited + 1))
    if [ $((waited % 30)) -eq 0 ]; then
      echo "     [waiting for session JSONL flush] ${waited}s" >> "$log"
    fi
  done
  if [ $found -eq 1 ]; then
    echo "     [session JSONL] visible after ${waited}s: $file" >> "$log"
  else
    echo "     [session JSONL] timed out after 240s (A11 will fail)" >> "$log"
  fi
  probe_rc=1
  if [ $found -eq 1 ]; then
    "$bin" src/sdks/resume-probe.ts "$sid" 8791 >> "$log" 2>&1
    probe_rc=$?
  fi
  "$bin" src/compare-assert.ts "$probe_rc" "$waited" "$found" >> "$log" 2>&1
  rc=$?
  { echo "$rc"; cat "$log"; } > "$result"
' _ "$ROOT" "$file" "$SID" "$RESULT" "$WATCH_LOG" "$BIN_TSX" < /dev/null > /dev/null 2>&1 &
watcher=$!

# ── Stage 3: Wait for watcher completion ──
deadline=420
waited_script=0
while [ ! -f "$RESULT" ]; do
  sleep 1
  waited_script=$((waited_script + 1))
  if [ $waited_script -ge $deadline ]; then
    echo "[Timeout] watcher did not finish within ${deadline}s" >&2
    if [ -f "$WATCH_LOG" ]; then cat "$WATCH_LOG" >&2; fi
    kill "$watcher" 2>/dev/null || true
    exit 3
  fi
done

rc=$(head -1 "$RESULT")
tail -n +2 "$RESULT"
rm -f "$RESULT" "$WATCH_LOG"
exit "$rc"
