#!/usr/bin/env bash
# Regression fixture for pretooluse-foreground-wait-guard.sh.
# The commands are taken from workhorse transcripts of 17-18 Dec 2026.

set -euo pipefail

. "$(dirname "$0")/fixture.sh"
HOOK="$HOOKS/pretooluse-foreground-wait-guard.sh"
[ -x "$HOOK" ] || { echo "ERROR: hook not executable at $HOOK" >&2; exit 2; }

FAILS=0
PASSES=0
CLEAN_HOME="$(mktemp -d)"
OFF_HOME="$(mktemp -d)"
mkdir -p "$OFF_HOME/.config/agent-workflow"
touch "$OFF_HOME/.config/agent-workflow/foreground-wait-guard-off"
trap 'rm -rf "$CLEAN_HOME" "$OFF_HOME"' EXIT

TEST_HOME="$CLEAN_HOME"
TEST_GUARD=""
TEST_BG=false

test_cmd() {
  local label="$1" expected="$2" cmd="$3" result decision
  result=$(jq -n --arg cmd "$cmd" --argjson bg "$TEST_BG" '{tool_name:"Bash",tool_input:{command:$cmd,run_in_background:$bg}}' \
    | env -u XDG_CONFIG_HOME -u AGENT_FOREGROUND_WAIT_GUARD ${TEST_GUARD:+AGENT_FOREGROUND_WAIT_GUARD=$TEST_GUARD} \
        HOME="$TEST_HOME" "$HOOK" 2>&1)
  decision=allow
  [ -n "$result" ] && decision=$(printf '%s' "$result" | jq -r '.hookSpecificOutput.permissionDecision // "allow"' 2>/dev/null)
  if [ "$decision" = "$expected" ]; then
    echo "PASS  [$expected]  $label"; PASSES=$((PASSES + 1))
  else
    echo "FAIL  expected=$expected got=$decision  $label  | cmd=$cmd"; FAILS=$((FAILS + 1))
  fi
}

WAIT_JOB='until [ -f ~/inbox/cloud-horse/done/crap-mut-gbt-probe-4/exit ] && [ -f ~/inbox/cloud-horse/done/crap-mut-cli-probe-1/exit ]; do sleep 30; done; echo both done'
WAIT_VAR='D=~/inbox/cloud-horse/done/pt-bundle-pkgs-profile-probe-1; for i in $(seq 1 40); do [ -f $D/exit ] && break; sleep 15; done; cat $D/result'
WAIT_CI='for i in $(seq 1 19); do s=$(gh pr checks 1382 -R DesertGOAT/goatprivate | awk -F"\t" '"'"'$1=="render-diff"{print $2}'"'"'); [ "$s" != pending ] && break; sleep 30; done'
WAIT_MULTI=$'while [ ! -e ~/inbox/cloud-horse/done/zdi-cr-probe-2/result ]\ndo\n  sleep 15\ndone'

HEREDOC_NOTE=$'cat > ~/.claude/handoffs/x.md <<\'E\'\nnext: until [ -f ~/inbox/cloud-horse/done/j-1/exit ]; do sleep 30; done\nE'
HEREDOC_JOB=$'cat > /tmp/s/job.sh <<EOF\nfor i in $(seq 1 40); do [ -f done/j-2/exit ] && break; sleep 15; done\nEOF\ncp /tmp/s/job.sh ~/inbox/cloud-horse/queue/'
HEREDOC_THEN_WAIT=$'cat > /tmp/s/n.md <<\'E\'\nnote\nE\nuntil [ -f ~/inbox/cloud-horse/done/j-3/exit ]; do sleep 30; done'

echo "== REFUSED in the foreground =="
test_cmd "until loop on two job exits"        deny "$WAIT_JOB"
test_cmd "for loop on a job dir variable"     deny "$WAIT_VAR"
test_cmd "for loop on gh pr checks"           deny "$WAIT_CI"
test_cmd "multi-line while loop"              deny "$WAIT_MULTI"
test_cmd "gh pr checks --watch"               deny "gh pr checks 3819 -R USAREUR-AF/goatcore --watch"
test_cmd "gh run watch"                       deny "gh run watch 47591133844 -R USAREUR-AF/goatcore"

echo
echo "== ALLOWED =="
test_cmd "read a finished job"                allow "cat ~/inbox/cloud-horse/done/gb373-push-transport-full-9/result"
test_cmd "one look at checks"                 allow "gh pr checks 3819 -R USAREUR-AF/goatcore"
test_cmd "loop with no sleep"                 allow 'for j in a b; do cat ~/inbox/cloud-horse/done/$j/exit; done'
test_cmd "sleep with no poll target"          allow 'for i in 1 2 3; do curl -s localhost:8080/health && break; sleep 2; done'
test_cmd "local test run"                     allow "cargo test -p goatbuilder --test legibility c11_deploy"
test_cmd "override in the command"            allow "AGENT_ALLOW_FOREGROUND_WAIT=1 $WAIT_JOB"
test_cmd "loop text in a heredoc note"       allow "$HEREDOC_NOTE"
test_cmd "job script written by heredoc"     allow "$HEREDOC_JOB"
test_cmd "wait after a heredoc is refused"   deny  "$HEREDOC_THEN_WAIT"
TEST_BG=true
test_cmd "same wait in the background"        allow "$WAIT_JOB"
TEST_BG=false
TEST_GUARD=off
test_cmd "guard off by environment"           allow "$WAIT_JOB"
TEST_GUARD=""
TEST_HOME="$OFF_HOME"
test_cmd "guard off by file"                  allow "$WAIT_JOB"

echo
echo "passed $PASSES, failed $FAILS"
[ "$FAILS" -eq 0 ]
