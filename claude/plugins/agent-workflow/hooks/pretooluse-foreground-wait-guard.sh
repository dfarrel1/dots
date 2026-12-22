#!/usr/bin/env bash
# PreToolUse hook — refuse a foreground Bash loop that sleeps until a cloud-horse
# job or a CI run finishes, and ask for the same command with run_in_background.
#
# A foreground wait holds the session for the whole wait: it answers no bus
# message, and when the tool's time limit ends the loop the session polls again
# with its whole context. Run in the background, the same loop costs nothing
# while it waits and the session is told when it ends.
#
# Refuses (Bash tool, run_in_background not true):
#   a loop (until / while / for ... do) that sleeps and reads a cloud-horse job
#   record (cloud-horse/done/<job>/..., or done/<job>/exit|result)
#   a loop that sleeps and reads `gh pr checks` or `gh run view`
#   gh pr checks --watch, gh run watch
# Allows everything else, including the same commands with run_in_background.
#
# On by default. Off:
#   AGENT_FOREGROUND_WAIT_GUARD=off in the environment, or
#   touch "${XDG_CONFIG_HOME:-$HOME/.config}/agent-workflow/foreground-wait-guard-off", or
#   foreground_wait_guard: off in the repo's .claude/agent-workflow.yaml.
# Single-shot override in the command string: AGENT_ALLOW_FOREGROUND_WAIT=1 <command>
#
# Fails open: no jq, unreadable input or any error allows the call.
# Input: JSON on stdin (Claude Code PreToolUse schema). Output: a deny decision or nothing.

set -uo pipefail

command -v jq >/dev/null 2>&1 || exit 0

# shellcheck source=lib.sh
. "$(dirname "$0")/lib.sh" 2>/dev/null || exit 0

INPUT="$(cat)" || exit 0

[ "$(printf '%s' "$INPUT" | jq -r '.tool_name // empty' 2>/dev/null)" = "Bash" ] || exit 0
[ "$(printf '%s' "$INPUT" | jq -r '.tool_input.run_in_background // false' 2>/dev/null)" = "true" ] && exit 0
CMD="$(printf '%s' "$INPUT" | jq -r '.tool_input.command // empty' 2>/dev/null)" || exit 0
[ -n "$CMD" ] || exit 0

GUARD="$(aw_env AGENT_FOREGROUND_WAIT_GUARD AGENT_FOREGROUND_WAIT_GUARD "")"
if [ -z "$GUARD" ]; then
  if [ -f "${XDG_CONFIG_HOME:-$HOME/.config}/agent-workflow/foreground-wait-guard-off" ]; then
    GUARD=off
  else
    GUARD="$(aw_get foreground_wait_guard on 2>/dev/null || echo on)"
  fi
fi
case "$(printf '%s' "$GUARD" | tr '[:upper:]' '[:lower:]')" in
  off|0|false|no) exit 0 ;;
esac

aw_cmd_has_override AGENT_ALLOW_FOREGROUND_WAIT AGENT_ALLOW_FOREGROUND_WAIT "$CMD" && exit 0

# Heredoc bodies are text being written (a handoff note, a job script for the
# relay), not commands this call runs: drop them before matching.
FLAT="$(printf '%s\n' "$CMD" | awk '
  skip { t = $0; sub(/^[\t]+/, "", t); if (t == term) skip = 0; next }
  {
    print
    if (match($0, /<<-?[[:space:]]*["'"'"']?[A-Za-z_][A-Za-z0-9_]*/)) {
      term = substr($0, RSTART, RLENGTH); sub(/^<<-?[[:space:]]*["'"'"']?/, "", term); skip = 1
    }
  }' 2>/dev/null | tr '\n' ' ')" || FLAT=""
[ -n "$FLAT" ] || exit 0
MATCH=""

if printf '%s' "$FLAT" | grep -qE '(^|[[:space:];&|(])gh[[:space:]]+(pr[[:space:]]+checks[^;&|]*--watch|run[[:space:]]+watch)'; then
  MATCH="a CI watch"
elif printf '%s' "$FLAT" | grep -qE '(^|[[:space:];&|(])(until|while|for)[[:space:]].*(;|[[:space:]])do([[:space:]]|$)' \
  && printf '%s' "$FLAT" | grep -qE '(^|[[:space:];&|(])sleep[[:space:]]+[0-9]'; then
  if printf '%s' "$FLAT" | grep -qE 'cloud-horse/done/|done/[^/[:space:]]+/(exit|result)'; then
    MATCH="a wait on a cloud-horse job"
  elif printf '%s' "$FLAT" | grep -qE 'gh[[:space:]]+(pr[[:space:]]+checks|run[[:space:]]+view)'; then
    MATCH="a wait on CI"
  fi
fi

[ -n "$MATCH" ] || exit 0

aw_deny "REFUSED in the foreground: $MATCH. Run the same command again with run_in_background: true. You are told when it ends, and until then you can answer the bus and do other work; read its output then.

If this wait must hold the turn, prefix the command with AGENT_ALLOW_FOREGROUND_WAIT=1. The person can turn the guard off with AGENT_FOREGROUND_WAIT_GUARD=off." || exit 0
exit 0
