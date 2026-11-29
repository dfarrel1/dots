#!/usr/bin/env bash
# run-all.sh — run every hook test suite; exit non-zero if any fails.
#
# Suites run in parallel, each with stdin closed (a hook that reads stdin cannot
# wait on the terminal) and a wall-clock limit: AGENT_HOOK_TEST_TIMEOUT seconds,
# default 600. A suite over the limit is killed and reported as TIMEOUT.
set -u
cd "$(dirname "$0")"
LIMIT="${AGENT_HOOK_TEST_TIMEOUT:-600}"
OUT="$(mktemp -d)"; trap 'rm -rf "$OUT"' EXIT
# The caller's git config must not reach any suite (fixture.sh sets it too, for
# suites run on their own).
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1

run_one() { # run_one <suite> — runs it under a watchdog, writes <name>.out and <name>.rc
  local t="$1" n="${1#./}" pid w rc
  set -m # the suite gets its own process group, so a timeout kills everything it started
  bash "$t" </dev/null >"$OUT/$n.out" 2>&1 &
  pid=$!
  set +m
  ( sleep "$LIMIT"; kill -TERM -- "-$pid" 2>/dev/null && echo timeout >"$OUT/$n.timeout"
    sleep 2; kill -KILL -- "-$pid" 2>/dev/null ) </dev/null >/dev/null 2>&1 &
  w=$!
  wait "$pid"; rc=$?
  kill "$w" 2>/dev/null; wait "$w" 2>/dev/null
  echo "$rc" >"$OUT/$n.rc"
}

for t in ./*-tests.sh; do run_one "$t" & done
wait

rc=0
for t in ./*-tests.sh; do
  n="${t#./}"
  if [ -f "$OUT/$n.timeout" ]; then
    printf 'TIMEOUT %s  (killed after %ss; last line: %s)\n' "$n" "$LIMIT" "$(tail -1 "$OUT/$n.out")"; rc=1
  elif [ "$(cat "$OUT/$n.rc")" = 0 ]; then
    printf 'ok    %s  (%s)\n' "$n" "$(tail -1 "$OUT/$n.out")"
  else
    printf 'FAIL  %s\n' "$n"; grep -E '^FAIL' "$OUT/$n.out" | head -20; rc=1
  fi
done
exit "$rc"
