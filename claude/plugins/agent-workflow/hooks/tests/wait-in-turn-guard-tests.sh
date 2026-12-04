#!/usr/bin/env bash
# Regression fixture for pretooluse-wait-in-turn-guard.sh.
set -euo pipefail

. "$(dirname "$0")/fixture.sh"
HOOK="$HOOKS/pretooluse-wait-in-turn-guard.sh"
[ -x "$HOOK" ] || { echo "ERROR: hook not executable at $HOOK" >&2; exit 2; }

FAILS=0; PASSES=0
CLEAN_HOME="$(mktemp -d)"; OFF_HOME="$(mktemp -d)"
mkdir -p "$OFF_HOME/.config/agent-workflow"; touch "$OFF_HOME/.config/agent-workflow/wait-guard-off"
SCRIPTS="$(mktemp -d)"
trap 'rm -rf "$CLEAN_HOME" "$OFF_HOME" "$SCRIPTS" "$FIX_ROOT"' EXIT
printf '#!/bin/bash\nwhile true; do\n  [ -f /tmp/x.done ] && break\n  sleep 30\ndone\n' > "$SCRIPTS/watch.sh"
printf '#!/bin/bash\necho hello\n' > "$SCRIPTS/build.sh"

TEST_HOME="$CLEAN_HOME"; TEST_GUARD=""
# check <label> <expected> <command> [timeout_ms] [background]
check() {
  local label="$1" expected="$2" cmd="$3" t="${4:-}" bg="${5:-false}" input result decision
  input="$(jq -n --arg c "$cmd" --arg t "$t" --argjson bg "$bg" \
    '{tool_name:"Bash",tool_input:({command:$c,run_in_background:$bg} + (if $t=="" then {} else {timeout:($t|tonumber)} end))}')"
  result="$(printf '%s' "$input" | env -u AGENT_WAIT_GUARD -u XDG_CONFIG_HOME -u BASH_DEFAULT_TIMEOUT_MS \
    ${TEST_GUARD:+AGENT_WAIT_GUARD=$TEST_GUARD} ${TEST_DEFAULT:+BASH_DEFAULT_TIMEOUT_MS=$TEST_DEFAULT} HOME="$TEST_HOME" "$HOOK" 2>&1)"
  decision=allow
  [ -n "$result" ] && decision="$(printf '%s' "$result" | jq -r '.hookSpecificOutput.permissionDecision // "allow"' 2>/dev/null)"
  if [ "$decision" = "$expected" ]; then echo "PASS  [$expected]  $label"; PASSES=$((PASSES+1))
  else echo "FAIL  expected=$expected got=$decision  $label | $cmd"; FAILS=$((FAILS+1)); fi
}
TEST_DEFAULT=""
UNTIL="timeout 590 bash -c 'until [ -f ~/x.done ]; do sleep 30; done'; cat ~/x.done"
SEQ='for i in $(seq 1 50); do [ -f j/run5.done ] && break; sleep 10; done'

echo "== ALLOWED =="
check "until-loop under the default timeout"   allow "$UNTIL"
check "until-loop with 120 s timeout"          allow "$UNTIL" 120000
check "until-loop in the background"           allow "$UNTIL" 600000 true
check "long build, no loop"                    allow "cargo test --workspace" 600000
check "loop without sleep"                     allow 'for f in *.md; do wc -l "$f"; done' 600000
check "sleep without loop"                     allow "make deploy && sleep 5 && curl -fsS localhost" 600000
check "script with no wait"                    allow "bash $SCRIPTS/build.sh" 600000
check "single-shot override"                   allow "AGENT_ALLOW_WAIT=1 $UNTIL" 600000
check "not a Bash call (empty command)"        allow "" 600000
TEST_GUARD=off; check "AGENT_WAIT_GUARD=off"   allow "$UNTIL" 600000; TEST_GUARD=""
TEST_HOME="$OFF_HOME"; check "wait-guard-off file" allow "$UNTIL" 600000; TEST_HOME="$CLEAN_HOME"

echo; echo "== REFUSED =="
check "until-loop, 590 s tool timeout"         deny "$UNTIL" 600000
check "seq loop with sleep, 600 s"             deny "$SEQ" 600000
check "while loop polling the bus"             deny 'while ! abus tail --bus goat | grep -q done; do sleep 20; done' 300000
check "watch script file"                      deny "bash $SCRIPTS/watch.sh" 600000
check "watch command"                          deny "watch -n 30 gh pr checks 12" 600000
TEST_DEFAULT=600000; check "default timeout raised to 600 s" deny "$UNTIL"; TEST_DEFAULT=""

echo; echo "passed $PASSES, failed $FAILS"
[ "$FAILS" -eq 0 ]
