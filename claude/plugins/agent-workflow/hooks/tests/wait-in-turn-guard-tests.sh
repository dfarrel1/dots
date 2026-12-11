#!/usr/bin/env bash
# Regression fixture for pretooluse-wait-in-turn-guard.sh.
# Exits non-zero when any expectation fails.

set -euo pipefail

. "$(dirname "$0")/fixture.sh"
HOOK="$HOOKS/pretooluse-wait-in-turn-guard.sh"
[ -x "$HOOK" ] || { echo "ERROR: hook not executable at $HOOK" >&2; exit 2; }

FAILS=0
PASSES=0
TEST_HOME="$(mktemp -d)"
OFF_HOME="$(mktemp -d)"
mkdir -p "$OFF_HOME/.config/agent-workflow"
touch "$OFF_HOME/.config/agent-workflow/wait-guard-off"
trap 'rm -rf "$TEST_HOME" "$OFF_HOME" "$FIX_ROOT"' EXIT

# A script that waits, and one that does not, for the .sh case.
printf '#!/bin/sh\nuntil [ -f done ]; do sleep 5; done\n' >"$TEST_HOME/wait.sh"
printf '#!/bin/sh\nfor f in *.txt; do wc -l "$f"; done\n' >"$TEST_HOME/count.sh"

# check <label> <expected> <command> [timeout] [run_in_background] [HOME] [env...]
check() {
  local label="$1" expected="$2" cmd="$3" timeout="${4:-}" bg="${5:-false}" home="${6:-$TEST_HOME}"
  shift 6 2>/dev/null || shift $#
  local input result decision
  input=$(jq -n --arg cmd "$cmd" --arg t "$timeout" --argjson bg "$bg" \
    '{tool_name:"Bash",tool_input:({command:$cmd,run_in_background:$bg} + (if $t=="" then {} else {timeout:($t|tonumber)} end))}')
  result=$(printf '%s' "$input" | env -u AGENT_WAIT_GUARD -u FOREMAIN_WAIT_GUARD -u BASH_DEFAULT_TIMEOUT_MS \
    -u XDG_CONFIG_HOME HOME="$home" "$@" "$HOOK" 2>&1)
  decision=allow
  [ -n "$result" ] && decision=$(printf '%s' "$result" | jq -r '.hookSpecificOutput.permissionDecision // "allow"' 2>/dev/null)
  if [ "$decision" = "$expected" ]; then
    echo "PASS  [$expected]  $label"; PASSES=$((PASSES + 1))
  else
    echo "FAIL  expected=$expected got=$decision  $label  | cmd=$cmd"; FAILS=$((FAILS + 1))
  fi
}

POLL='until grep -q test_rc /tmp/x/tasks/b1.output; do sleep 20; done; tail -5 /tmp/x/tasks/b1.output'

echo "== REFUSED =="
check "poll own task output, 30 min timeout"   deny  "$POLL" 1800000
check "until ! kill -0, 10 min"                 deny  'until ! kill -0 1234 2>/dev/null; do sleep 5; done' 600000
check "while gh pr checks, 20 min"              deny  'while ! gh pr checks 12 | grep -q pass; do sleep 30; done' 1200000
check "for-seq 60 x sleep 5, 5 min"             deny  'for i in $(seq 1 60); do test -f x && break; sleep 5; done' 300000
check "watch -n, 10 min"                        deny  'watch -n 30 gh run list' 600000
check "script that waits, 10 min"               deny  "bash $TEST_HOME/wait.sh" 600000
check "script via ~, 10 min"                    deny  "cd /tmp && ~/wait.sh" 600000
check "for-seq 30 x sleep 20 on a job queue"   deny  'cd ~/inbox/q; for i in $(seq 1 30); do ls running/j* && break; sleep 20; done' 660000
check "for {1..60} x sleep 5"                   deny  'for i in {1..60}; do pgrep -f x.sh || break; sleep 5; done' 400000
check "until loop after a heredoc"              deny  "$(printf 'cat > a.txt <<EOF\nhello\nEOF\nuntil [ -f done ]; do sleep 5; done')" 600000
check "default timeout raised by env"           deny  "$POLL" "" false "$TEST_HOME" BASH_DEFAULT_TIMEOUT_MS=900000

echo "== ALLOWED =="
check "same poll, in the background"            allow "$POLL" 1800000 true
check "same poll, default timeout (120 s)"      allow "$POLL"
check "same poll, 180 s exactly"                allow "$POLL" 180000
check "long build, no loop"                     allow 'cargo test -q -p goatbuilder' 1600000
check "readiness loop, seq 30 x sleep 1"        allow 'docker run -d --name pg postgres:16; for i in $(seq 30); do docker exec pg pg_isready && break; sleep 1; done; go test ./...' 900000
check "for over a list, sleep 120 elsewhere"    allow 'docker run -d busybox sleep 120; for n in a b; do docker exec x ping -c1 $n; done' 200000
check "loop words only inside a heredoc"        allow "$(printf "python3 - <<'PY'\nwhile True:\n    time.sleep(1)\nPY\necho done")" 600000
check "tab-indented <<- heredoc"                allow "$(printf 'cat <<-EOF\n\tuntil x; do sleep 9; done\n\tEOF\necho ok')" 600000
check "while in a commit message, sleep later"  allow 'git commit -m "hold the slot while its peer restarts"; sleep 5; git push' 500000
check "loop without sleep"                      allow 'for f in *.rs; do wc -l $f; done' 600000
check "sleep without loop"                      allow 'sleep 30; gh pr checks 12' 600000
check "script that does not wait"               allow "bash $TEST_HOME/count.sh" 600000
check "word containing until"                   allow 'grep -r untilDone src; sleep 1' 600000
check "one-shot AGENT_ALLOW_WAIT=1"             allow "AGENT_ALLOW_WAIT=1 $POLL" 1800000
check "one-shot FOREMAIN_ALLOW=wait-in-turn"    allow "FOREMAIN_ALLOW=wait-in-turn $POLL" 1800000
check "session off: AGENT_WAIT_GUARD=off"       allow "$POLL" 1800000 false "$TEST_HOME" AGENT_WAIT_GUARD=off
check "session off: FOREMAIN_WAIT_GUARD=0"      allow "$POLL" 1800000 false "$TEST_HOME" FOREMAIN_WAIT_GUARD=0
check "machine off: wait-guard-off file"        allow "$POLL" 1800000 false "$OFF_HOME"

echo "== NOT BASH, FAILS OPEN =="
r=$(printf '%s' '{"tool_name":"Edit","tool_input":{"file_path":"x"}}' | HOME="$TEST_HOME" "$HOOK"; echo "rc=$?")
if [ "$r" = "rc=0" ]; then echo "PASS  Edit passes"; PASSES=$((PASSES + 1)); else echo "FAIL  Edit: $r"; FAILS=$((FAILS + 1)); fi
r=$(printf 'not json' | HOME="$TEST_HOME" "$HOOK"; echo "rc=$?")
if [ "$r" = "rc=0" ]; then echo "PASS  bad input passes"; PASSES=$((PASSES + 1)); else echo "FAIL  bad input: $r"; FAILS=$((FAILS + 1)); fi

echo
echo "$PASSES passed, $FAILS failed"
[ "$FAILS" -eq 0 ]
