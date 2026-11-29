#!/usr/bin/env bash
# Tests for pretooluse-agent-reference-guard.sh.
#
# These cases pin both directions: what must be refused, and what must keep
# working, because a guard that refuses ordinary greps and history reads would be
# turned off within a day.
set -uo pipefail
. "$(dirname "$0")/fixture.sh"
G="$HOOKS/pretooluse-agent-reference-guard.sh"
fail=0

# The guard is opt-in. MODE is passed as AGENT_REFERENCE_GUARD; empty = unset.
MODE=on
decide() {
  local out
  out=$(jq -Rn --arg c "$1" '{tool_name:"Bash",tool_input:{command:$c}}' \
        | env -u AGENT_REFERENCE_GUARD -u GOAT_REFERENCE_GUARD ${MODE:+AGENT_REFERENCE_GUARD=$MODE} "$G")
  if [ -z "$out" ]; then echo allow
  else printf '%s' "$out" | jq -r '.hookSpecificOutput.permissionDecision'; fi
}

expect() { # expect <want> <label> <cmd>
  local got; got=$(decide "$3")
  if [ "$got" = "$1" ]; then
    printf 'ok    %-46s %s\n' "$2" "$got"
  else
    printf 'FAIL  %-46s want=%s got=%s\n' "$2" "$1" "$got"; fail=1
  fi
}

BAD_FILE=$(mktemp); printf 'fix: y\n\n[track: t]\n\nClaude-Session: https://claude.ai/code/session_01\n' > "$BAD_FILE"
GOOD_FILE=$(mktemp); printf 'fix: y\n\n[track: t]\n\nSigned-off-by: a <a@b>\n' > "$GOOD_FILE"

# --- must refuse -----------------------------------------------------------
expect deny  "commit -m with the session trailer" \
  'git -C /w commit -s -m "fix: x

Claude-Session: https://claude.ai/code/session_01"'
expect deny  "commit -m with a bare claude.ai link"   'git commit -m "see https://claude.ai/code/x"'
expect deny  "commit -m with anthropic.com"           'git -C /w commit -m "ref anthropic.com/x"'
expect deny  "commit -F pointing at a dirty file"     "git -C /w commit -s -F $BAD_FILE"
expect deny  "gh pr create --body with the URL"       'gh pr create --body "https://claude.ai/code/x"'
expect deny  "gh pr edit --body-file (dirty)"         "gh pr edit 1 --body-file $BAD_FILE"
expect deny  "git tag -m"                             'git tag -a v1 -m "claude.ai"'

# --- must allow ------------------------------------------------------------
expect allow "clean commit -F"                        "git -C /w commit -s -F $GOOD_FILE"
expect allow "clean inline commit"                    'git -C /w commit -s -m "fix: z [track: t]"'
expect allow "reading history for the pattern"        'git log -1 --format=%B | grep claude.ai'
expect allow "grepping docs for the pattern"          'grep -rn "claude.ai" docs/'
expect allow "clean gh pr create"                     'gh pr create --title x --body "does a thing"'
expect allow "unrelated command"                      'ls -la'
expect allow "git status"                             'git -C /w status --short'

TRAILER_MSG='fix: z

Co-Authored-By: Claude Opus <noreply@anthropic.com>'
TRAILER_FILE=$(mktemp); printf 'fix: y\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n' > "$TRAILER_FILE"

# --- on: Claude Code's default co-author trailer passes, the rest does not --
expect allow "on: co-author trailer inline"           "git commit -m \"$TRAILER_MSG\""
expect allow "on: co-author trailer in -F file"       "git commit -F $TRAILER_FILE"
expect deny  "on: trailer does not hide a session URL" "git commit -m \"$TRAILER_MSG
see https://claude.ai/code/x\""

# --- one-shot override ------------------------------------------------------
expect allow "override in the command"                'AGENT_ALLOW_AGENT_REFS=1 git commit -m "docs: link anthropic.com/sdk"'
expect allow "override (GOAT_ alias)"                 'GOAT_ALLOW_AGENT_REFS=1 git commit -m "docs: link anthropic.com/sdk"'

# --- strict: the trailer is refused too ------------------------------------
MODE=strict
expect deny  "strict: co-author trailer inline"       "git commit -m \"$TRAILER_MSG\""
expect deny  "strict: co-author trailer in -F file"   "git commit -F $TRAILER_FILE"

# --- off by default; the marker key turns it on; env off beats the marker --
MODE=""
expect allow "unset: off by default"                  'git commit -m "see https://claude.ai/code/x"'
expect allow "unset: trailer allowed"                 "git commit -m \"$TRAILER_MSG\""
printf 'version: 1\nagent_refs: refuse\n' > "$FIX_REPO/.claude/agent-workflow.yaml"
expect deny  "marker agent_refs: refuse turns it on"  'git commit -m "see https://claude.ai/code/x"'
expect allow "marker on: trailer still allowed"       "git commit -m \"$TRAILER_MSG\""
printf 'version: 1\nagent_refs: strict\n' > "$FIX_REPO/.claude/agent-workflow.yaml"
expect deny  "marker agent_refs: strict refuses trailer" "git commit -m \"$TRAILER_MSG\""
MODE=off
expect allow "env off beats the marker"               'git commit -m "see https://claude.ai/code/x"'
MODE=on
printf 'version: 1\nworktrees_dir: .claude/worktrees\n' > "$FIX_REPO/.claude/agent-workflow.yaml"

rm -f "$BAD_FILE" "$GOOD_FILE" "$TRAILER_FILE"
[ "$fail" = "0" ] && echo "PASS" || { echo "FAILURES"; exit 1; }
