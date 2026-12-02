#!/usr/bin/env bash
# Tests for context-budget.sh: thresholds, the 24-hour rule, the off switch,
# configuration, and fail-open on every bad input (no output, exit 0).
set -u

# shellcheck source=fixture.sh disable=SC2016
. "$(dirname "$0")/fixture.sh"
HOOK="$HOOKS/context-budget.sh"
unset AGENT_CONTEXT_BUDGET AGENT_CONTEXT_BUDGET_WARN AGENT_CONTEXT_BUDGET_HANDOFF AGENT_CONTEXT_BUDGET_HOURS

PASSES=0; FAILS=0
T="$FIX_ROOT/t.jsonl"
NOW="$(date -u +%Y-%m-%dT%H:%M:%S.000Z)"
OLD="$(date -u -d '-25 hours' +%Y-%m-%dT%H:%M:%S.000Z 2>/dev/null || date -u -v-25H +%Y-%m-%dT%H:%M:%S.000Z)"

user() { printf '{"type":"user","timestamp":"%s","message":{"role":"user","content":"hi"}}\n' "$1"; }
asst() { # asst <input> <cache_read> <cache_creation> [sidechain]
  printf '{"type":"assistant","isSidechain":%s,"timestamp":"%s","message":{"role":"assistant","usage":{"input_tokens":%s,"cache_read_input_tokens":%s,"cache_creation_input_tokens":%s,"output_tokens":9}}}\n' \
    "${4:-false}" "$NOW" "$1" "$2" "$3"
}

expect() { # expect <name> <expected stdout> [env...]
  local name="$1" want="$2" got rc; shift 2
  got="$(env "$@" bash -c 'printf "{\"transcript_path\":\"%s\"}" "$0" | bash "$1"' "$T" "$HOOK")"; rc=$?
  if [ "$rc" = 0 ] && [ "$got" = "$want" ]; then PASSES=$((PASSES+1))
  else FAILS=$((FAILS+1)); echo "FAIL $name: rc=$rc got='$got' want='$want'"; fi
}

{ user "$NOW"; asst 10 90000 1000; } >"$T"
expect "under warn is silent" ""

{ user "$NOW"; asst 2 150000 1000; } >"$T"
expect "over 150k plans a handoff" "context 151k: plan a handoff"

{ user "$NOW"; asst 2 150000 1000; asst 5 200000 3000; } >"$T"
expect "last usage wins, over 200k says now" "context 203k: write a handoff now and restart fresh"

{ user "$NOW"; asst 5 210000 0; asst 1 1000 0 true; } >"$T"
expect "sidechain entries are ignored" "context 210k: write a handoff now and restart fresh"

{ user "$OLD"; asst 1 50000 0; } >"$T"
expect "24 hours old says now at low context" "context 50k: write a handoff now and restart fresh"

{ user "$NOW"; asst 2 150000 1000; } >"$T"
expect "off switch" "" AGENT_CONTEXT_BUDGET=off
expect "custom warn" "" AGENT_CONTEXT_BUDGET_WARN=160000
expect "custom handoff" "context 151k: write a handoff now and restart fresh" AGENT_CONTEXT_BUDGET_HANDOFF=100000
expect "non-numeric setting fails open" "" AGENT_CONTEXT_BUDGET_WARN=lots

{ user "$NOW"; asst 2 160000 0; echo '{"type":"assistant","message":{"usage":'; } >"$T"
expect "truncated last line is skipped" "context 160k: plan a handoff"

printf 'not json\n' >"$T"
expect "garbage transcript is silent" ""

rm -f "$T"
expect "missing transcript is silent" ""

got="$(printf 'not json' | bash "$HOOK")"; rc=$?
if [ "$rc" = 0 ] && [ -z "$got" ]; then PASSES=$((PASSES+1)); else FAILS=$((FAILS+1)); echo "FAIL bad stdin: rc=$rc got='$got'"; fi

got="$(printf '{"transcript_path":"/nonexistent/x.jsonl"}' | PATH=/nonexistent /bin/bash "$HOOK" 2>/dev/null)"; rc=$?
if [ "$rc" = 0 ] && [ -z "$got" ]; then PASSES=$((PASSES+1)); else FAILS=$((FAILS+1)); echo "FAIL no jq: rc=$rc got='$got'"; fi

echo "$PASSES passed, $FAILS failed"
[ "$FAILS" = 0 ]
