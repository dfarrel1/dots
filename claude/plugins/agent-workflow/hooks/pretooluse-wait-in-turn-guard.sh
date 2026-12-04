#!/usr/bin/env bash
# PreToolUse hook — refuse a foreground Bash call that waits in a sleep loop
# for longer than the default tool timeout.
#
# The habit it stops: `timeout 590 bash -c 'until [ -f x.done ]; do sleep 30; done'`
# run in the foreground with a 10-minute tool timeout, again and again. The
# session holds its turn while it waits and re-reads its whole context on
# every return. Run in the background, the same loop costs nothing while it
# waits and the session is re-invoked when it exits.
#
# Refuses (Bash tool, run_in_background not true) when BOTH hold:
#   - the command, or a script file it runs, has a loop (until / while / for)
#     and a `sleep N`, or runs `watch`;
#   - the call may run past 180 s: tool_input.timeout above 180000 ms, or no
#     timeout given and BASH_DEFAULT_TIMEOUT_MS above 180000.
# A short wait (a service coming up under the default 120 s timeout) passes.
#
# Off switches:
#   AGENT_WAIT_GUARD=off in the environment (a headless runner that must wait
#   in the foreground sets this), or
#   touch "${XDG_CONFIG_HOME:-$HOME/.config}/agent-workflow/wait-guard-off".
# Single-shot, in the command string: AGENT_ALLOW_WAIT=1 <command>
#
# Fails open: any error reading the input allows the call.
# Input: JSON on stdin (Claude Code PreToolUse schema).
# Output: JSON on stdout. Exit 0 always; permissionDecision controls allow/deny.

set -uo pipefail

case "$(printf '%s' "${AGENT_WAIT_GUARD:-on}" | tr '[:upper:]' '[:lower:]')" in
  off|0|false|no) exit 0 ;;
esac
[ -f "${XDG_CONFIG_HOME:-$HOME/.config}/agent-workflow/wait-guard-off" ] && exit 0

INPUT="$(cat)" || exit 0
# Fast exit, no subprocess: nearly every call has no sleep, watch or script in it,
# or cannot run past the default timeout.
case "$INPUT" in *sleep*|*watch*|*.sh*) ;; *) exit 0 ;; esac
case "$INPUT" in *'"timeout"'*) ;; *) [ "${BASH_DEFAULT_TIMEOUT_MS:-120000}" -gt 180000 ] 2>/dev/null || exit 0 ;; esac

# shellcheck source=lib.sh
. "$(dirname "$0")/lib.sh" 2>/dev/null || exit 0
FIELDS="$(printf '%s' "$INPUT" | jq -r '[.tool_name // "", (.tool_input.run_in_background // false | tostring), (.tool_input.timeout // "" | tostring)] | @tsv' 2>/dev/null)" || exit 0
IFS=$'\t' read -r TOOL_NAME BG TIMEOUT_MS <<< "$FIELDS"
[ "$TOOL_NAME" = "Bash" ] || exit 0
[ "$BG" = "true" ] && exit 0

CMD="$(printf '%s' "$INPUT" | jq -r '.tool_input.command // empty' 2>/dev/null)" || exit 0
[ -n "$CMD" ] || exit 0
aw_cmd_has_override AGENT_ALLOW_WAIT AGENT_ALLOW_WAIT "$CMD" && exit 0

# How long the call may run, in ms.
LIMIT_MS="$TIMEOUT_MS"
[ -n "$LIMIT_MS" ] || LIMIT_MS="${BASH_DEFAULT_TIMEOUT_MS:-120000}"
case "$LIMIT_MS" in ''|*[!0-9]*) exit 0 ;; esac
[ "$LIMIT_MS" -gt 180000 ] || exit 0

is_wait() { # is_wait <text> — a loop with a sleep in it, or watch
  local t="$1"
  if printf '%s' "$t" | grep -qE '(^|[[:space:];&|(`"'"'"'])(until|while|for)[[:space:]]' \
     && printf '%s' "$t" | grep -qE '(^|[[:space:];&|(`"'"'"'])sleep[[:space:]]+[0-9]'; then
    return 0
  fi
  printf '%s' "$t" | grep -qE '(^|[[:space:];&|(`"'"'"'])watch[[:space:]]+-' && return 0
  return 1
}

WAIT=""
if is_wait "$CMD"; then
  WAIT=yes
else
  # A script the command runs: `bash x.sh`, `sh x.sh`, `./x.sh`, `/path/x.sh`.
  while IFS= read -r f; do
    f="${f/#\~/$HOME}"
    [ -f "$f" ] || continue
    [ "$(wc -c < "$f" 2>/dev/null || echo 0)" -le 65536 ] || continue
    if is_wait "$(cat "$f" 2>/dev/null)"; then WAIT=yes; break; fi
  done < <(printf '%s' "$CMD" | grep -oE '(^|[[:space:];&|(])(bash[[:space:]]+|sh[[:space:]]+)?[~./][^[:space:];&|)]*\.sh' | sed -E 's/^[[:space:];&|(]*((bash|sh)[[:space:]]+)?//')
fi
[ -n "$WAIT" ] || exit 0

aw_deny "REFUSED: a foreground sleep loop with a $((LIMIT_MS / 1000)) s tool timeout. Waiting inside the turn holds the session and re-reads its whole context on every return.

Run the same command with run_in_background: true. You are re-invoked when it exits, so make the loop exit on the condition you are waiting for (the .done file, the job result, the bus line). For a stream of events, use Monitor.

If this wait must hold the turn (a headless run that ends when its turn ends), prefix the command with AGENT_ALLOW_WAIT=1, or set AGENT_WAIT_GUARD=off for the run."
exit 0
