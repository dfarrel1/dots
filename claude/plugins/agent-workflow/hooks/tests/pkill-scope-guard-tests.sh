#!/usr/bin/env bash
# Regression fixture for pretooluse-pkill-scope-guard.sh.
# Exits non-zero on first failed expectation.

set -euo pipefail

. "$(dirname "$0")/fixture.sh"
HOOK="$HOOKS/pretooluse-pkill-scope-guard.sh"
unset AGENT_PKILL_SCOPE_GUARD AGENT_ALLOW_BROAD_PKILL
export XDG_CONFIG_HOME="$FIX_ROOT/xdg"

if [ ! -x "$HOOK" ]; then
  echo "ERROR: hook not executable at $HOOK" >&2
  exit 2
fi

FAILS=0
PASSES=0

run_hook() {
  local cmd="$1" bg="${2:-false}"
  printf '%s' "$(jq -n --arg cmd "$cmd" --argjson bg "$bg" '{tool_name:"Bash",tool_input:{command:$cmd,run_in_background:$bg}}')" | "$HOOK" 2>&1
}

test_cmd() {
  local label="$1" expected="$2" cmd="$3"
  local result decision="allow"
  result=$(run_hook "$cmd")
  if [ -n "$result" ]; then
    decision=$(printf '%s' "$result" | jq -r '.hookSpecificOutput.permissionDecision // "allow"' 2>/dev/null)
  fi
  if [ "$decision" = "$expected" ]; then
    echo "PASS  [$expected]  $label"
    PASSES=$((PASSES + 1))
  else
    echo "FAIL  expected=$expected got=$decision  $label  | cmd=$cmd"
    FAILS=$((FAILS + 1))
  fi
}

echo "== DENIED: the sleep program in any form =="
test_cmd "pkill -x sleep"                        deny "pkill -u \"\$USER\" -x sleep -f 2>/dev/null; echo done"
test_cmd "pkill -f 'sleep 3300'"                 deny "pkill -u \$(id -u) -f 'sleep 3300'"
test_cmd "pkill -f '^sleep 30\$'"                deny "pkill -u \"\$USER\" -f '^sleep 30\$' 2>/dev/null; cd ~/wt && make"
test_cmd "killall sleep"                         deny "killall sleep"
test_cmd "pkill sleep"                           deny "pkill sleep"

echo "== DENIED: a -f pattern with no directory of its own =="
test_cmd "pkill -f watch-prs.sh"                 deny "pkill -f watch-prs.sh; sleep 1; pgrep -f watch-prs.sh || echo stopped"
test_cmd "pkill -f scratchpad/watch.sh"          deny "pkill -f 'scratchpad/watch.sh' ; pkill -f 'runner-watch/watch.sh'"
test_cmd "pkill -f 'go test ./...'"              deny "pkill -f 'go test -count=1 -timeout 18m ./...'"
test_cmd "pkill -f 'cargo test -p goatbuilder'"  deny "pkill -f 'cargo test --locked -p goatbuilder'"
test_cmd "pkill -f 'gh pr view 400 ...'"         deny "pkill -f 'gh pr view 400 -R USAREUR-AF/goatcore-private --json state'"
test_cmd "pkill -f with a session dir after a broad one" deny "pkill -f encgsvc-watch.sh; pkill -f /tmp/claude-1000/s/1234/scratchpad/w.sh"

echo "== DENIED: a bare program name every session runs =="
test_cmd "pkill -9 -x script"                    deny "pkill -9 -x script"
test_cmd "killall python3"                       deny "killall python3"
test_cmd "pkill -TERM cargo"                     deny "pkill -TERM cargo"

echo "== ALLOWED: scoped kills =="
test_cmd "pkill -f own scratch dir"              allow "pkill -f '/tmp/claude-1000/s/946473083162/scratchpad/watch.sh'"
test_cmd "pkill -f \$S/watch.sh"                 allow "S=/tmp/claude-1000/s/1/scratchpad; pkill -f \"\$S/watch.sh\"; echo \$?"
test_cmd "pkill -f ~/.cache/<lane>/watch.sh"     allow "pkill -u \$(id -u) -f \"\$HOME/.cache/gb-c4/watch.sh\""
test_cmd "pkill -f lane/script"                  allow "pkill -f 'fm-drift/watch-bus.sh'"
test_cmd "pkill -f 103235225711/scratchpad/watch-" allow "pkill -f \"103235225711/scratchpad/watch-\" ; sleep 1; echo stopped"
test_cmd "pkill -P \$pid"                        allow "pkill -P \"\$p\" 2>/dev/null; kill \"\$p\" 2>/dev/null || true"
test_cmd "pkill -P 12345"                        allow "pkill -P 12345"
test_cmd "kill a pid"                            allow "kill 2257431; kill -0 2257431 || echo gone"
test_cmd "pkill -TERM nbfw (own binary)"         allow "pkill -TERM nbfw; sleep 1"
test_cmd "pgrep only"                            allow "pgrep -fa sleep | head"
test_cmd "no kill at all"                        allow "sleep 30; cat out.log"
test_cmd "sed editing a line with pkill"         allow "sed -i 's/^  pkill -P \"\\\$p\" 2>\\/dev\\/null; kill/  pkill -P \"\$p\" || true; kill/' tests/t.bats"
test_cmd "word containing pkill"                 allow "grep -n unpkill file; echo pkillable"
test_cmd "abus warn text mentioning pkill -x sleep" allow "abus warn --bus goat \"at 08:20Z I ran pkill -x sleep for my user\""

echo "== OVERRIDES =="
test_cmd "AGENT_ALLOW_BROAD_PKILL=1 in the command" allow "AGENT_ALLOW_BROAD_PKILL=1 pkill -x sleep"
result=$(printf '%s' "$(jq -n '{tool_name:"Bash",tool_input:{command:"pkill -x sleep"}}')" | AGENT_PKILL_SCOPE_GUARD=off "$HOOK")
if [ -z "$result" ]; then echo "PASS  [allow]  AGENT_PKILL_SCOPE_GUARD=off"; PASSES=$((PASSES + 1)); else echo "FAIL  AGENT_PKILL_SCOPE_GUARD=off still denied"; FAILS=$((FAILS + 1)); fi
mkdir -p "$XDG_CONFIG_HOME/agent-workflow" && touch "$XDG_CONFIG_HOME/agent-workflow/pkill-scope-guard-off"
test_cmd "off file under XDG_CONFIG_HOME"        allow "pkill -x sleep"
rm -f "$XDG_CONFIG_HOME/agent-workflow/pkill-scope-guard-off"
test_cmd "off file removed: denied again"        deny "pkill -x sleep"
printf 'version: 1\nworktrees_dir: .claude/worktrees\npkill_scope_guard: off\n' > "$FIX_REPO/.claude/agent-workflow.yaml"
test_cmd "marker pkill_scope_guard: off"         allow "pkill -x sleep"
printf 'version: 1\nworktrees_dir: .claude/worktrees\n' > "$FIX_REPO/.claude/agent-workflow.yaml"

echo "== FAILS OPEN =="
result=$(printf 'not json' | "$HOOK" 2>&1 || true)
if [ -z "$result" ]; then echo "PASS  [allow]  unreadable input"; PASSES=$((PASSES + 1)); else echo "FAIL  unreadable input produced output: $result"; FAILS=$((FAILS + 1)); fi
result=$(printf '%s' "$(jq -n '{tool_name:"Read",tool_input:{file_path:"/etc/hosts"}}')" | "$HOOK" 2>&1)
if [ -z "$result" ]; then echo "PASS  [allow]  other tool"; PASSES=$((PASSES + 1)); else echo "FAIL  other tool denied"; FAILS=$((FAILS + 1)); fi

echo
echo "passes=$PASSES fails=$FAILS"
[ "$FAILS" -eq 0 ]
