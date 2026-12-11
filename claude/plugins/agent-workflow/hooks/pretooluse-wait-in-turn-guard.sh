#!/usr/bin/env bash
# PreToolUse hook — refuse a foreground Bash call that waits in a sleep loop and
# may run past three minutes. foremain's guard.wait-in-turn steps aside when this
# script is installed; this rule is narrower than foremain's (see the for loop).
#
# A session that waits inside its turn holds the turn for the whole wait. Run in
# the background, the same loop costs nothing while it waits, and Claude Code
# gives the session a new turn when it exits.
#
# Refuses (Bash tool only) when both hold:
#   - the command, or a .sh script it runs (bash x.sh, sh x.sh, ./x.sh, /path/x.sh,
#     ~/x.sh; up to 64 KiB), with heredoc bodies removed, waits: an until or while
#     loop and a `sleep N`; a for loop over $(seq ...) or {a..b} whose count times
#     its longest sleep passes 180 s; or `watch -...`. A short readiness loop
#     (for i in $(seq 30); do pg_isready && break; sleep 1; done) is not a wait;
#   - the call may run past 180 s: its own timeout, else BASH_DEFAULT_TIMEOUT_MS,
#     else Claude Code's default of 120000 ms.
# A call with run_in_background: true passes.
#
# On by default. Off for a session: AGENT_WAIT_GUARD=off (alias FOREMAIN_WAIT_GUARD).
# Off for the machine: touch "${XDG_CONFIG_HOME:-$HOME/.config}/agent-workflow/wait-guard-off".
# One command, in the command string: AGENT_ALLOW_WAIT=1 <command>, or
# FOREMAIN_ALLOW=wait-in-turn <command>.
#
# Fails open: without jq, or on any error, the call is allowed.
# Input: JSON on stdin (Claude Code PreToolUse schema).
# Output: JSON on stdout. Exit 0 always; permissionDecision controls allow/deny.

set -uo pipefail

# shellcheck source=lib.sh
. "$(dirname "$0")/lib.sh" || exit 0

command -v jq >/dev/null 2>&1 || exit 0
aw_repo_registers pretooluse-wait-in-turn-guard.sh && exit 0

case "$(aw_env AGENT_WAIT_GUARD FOREMAIN_WAIT_GUARD on | tr '[:upper:]' '[:lower:]')" in
  off|0|false|no) exit 0 ;;
esac
[ -f "${XDG_CONFIG_HOME:-$HOME/.config}/agent-workflow/wait-guard-off" ] && exit 0

INPUT="$(cat)" || exit 0
[ "$(printf '%s' "$INPUT" | jq -r '.tool_name // empty' 2>/dev/null)" = "Bash" ] || exit 0
[ "$(printf '%s' "$INPUT" | jq -r '.tool_input.run_in_background // false' 2>/dev/null)" = "true" ] && exit 0

CMD="$(printf '%s' "$INPUT" | jq -r '.tool_input.command // empty' 2>/dev/null)"
[ -n "$CMD" ] || exit 0

TIMEOUT="$(printf '%s' "$INPUT" | jq -r '.tool_input.timeout // empty' 2>/dev/null)"
case "$TIMEOUT" in ''|*[!0-9]*) TIMEOUT="${BASH_DEFAULT_TIMEOUT_MS:-120000}" ;; esac
case "$TIMEOUT" in ''|*[!0-9]*) TIMEOUT=120000 ;; esac
[ "$TIMEOUT" -gt 180000 ] || exit 0

aw_cmd_has_override AGENT_ALLOW_WAIT AGENT_ALLOW_WAIT "$CMD" && exit 0
printf '%s' "$CMD" | grep -qE "(^|[[:space:];&|(])FOREMAIN_ALLOW=['\"]?[A-Za-z0-9_.,-]*wait-in-turn" && exit 0

B='(^|[[:space:];&|(`"'"'"'])'
noheredoc() { # noheredoc — stdin without the bodies of heredocs
  awk '
    d != "" { t = $0; if (strip) sub(/^\t+/, "", t); if (t == d) d = ""; next }
    { print
      if (match($0, /<<-?[[:space:]]*["'"'"']?[A-Za-z_][A-Za-z0-9_]*/)) {
        h = substr($0, RSTART, RLENGTH); strip = (h ~ /^<<-/)
        sub(/^<<-?[[:space:]]*["'"'"']?/, "", h); d = h
      } }'
}
waits() { # waits <text> — true when the text waits in a loop, or runs watch -
  local t n m
  t="$(printf '%s\n' "$1" | noheredoc)"
  printf '%s' "$t" | grep -qE "${B}watch[[:space:]]+-" && return 0
  printf '%s' "$t" | grep -qE "${B}sleep[[:space:]]+[0-9]" || return 1
  printf '%s' "$t" | grep -qE "${B}(until|while)[[:space:]].*;[[:space:]]*do([[:space:]]|\$)" && return 0
  printf '%s' "$t" | grep -qE "${B}for[[:space:]]" || return 1
  # A for loop waits when its count times its longest sleep passes 180 s.
  n="$(printf '%s' "$t" | grep -oE '\$\(seq[[:space:]]+([0-9]+[[:space:]]+)*[0-9]+\)|\{[0-9]+\.\.[0-9]+\}' |
    grep -oE '[0-9]+[)}]$' | tr -d ')}' | sort -n | tail -1)"
  m="$(printf '%s' "$t" | grep -oE "${B}sleep[[:space:]]+[0-9]+" | grep -oE '[0-9]+$' | sort -n | tail -1)"
  [ -n "$n" ] && [ -n "$m" ] && [ $((n * m)) -gt 180 ]
}

WHERE=""
if waits "$CMD"; then
  WHERE="the command"
else
  while IFS= read -r s; do
    s="${s#[[:space:];&|(]}"; s="${s#bash}"; s="${s#sh}"; s="${s#"${s%%[!$' \t']*}"}"
    # shellcheck disable=SC2088  # a literal ~/ in the command text
    case "$s" in "~/"*) s="$HOME/${s#"~/"}" ;; esac
    [ -f "$s" ] && [ "$(wc -c <"$s" 2>/dev/null || echo 99999999)" -le 65536 ] || continue
    if waits "$(cat "$s" 2>/dev/null)"; then WHERE="$s"; break; fi
  done < <(printf '%s' "$CMD" | grep -oE '(^|[[:space:];&|(])((bash|sh)[[:space:]]+)?[~./][^[:space:];&|)]*\.sh' 2>/dev/null)
fi
[ -n "$WHERE" ] || exit 0

aw_deny "REFUSED: a wait loop in the foreground (${WHERE} loops with sleep or runs watch, and the call may run $((TIMEOUT / 1000)) s).

Waiting inside the turn holds the session for the whole wait, and Claude Code
moves a call to the background after 10 minutes whatever its timeout. Instead:

  - Start the thing you are waiting for with run_in_background: true. Claude Code
    gives you a new turn when it ends; do not poll its output file or its pid.
  - To wait for an outside event (CI, a job, a file another process writes), run
    the same loop with run_in_background: true and carry on with other work.
  - A short check (timeout 180000 or less) is not refused.

One command may pass with AGENT_ALLOW_WAIT=1 <command>. Off for this machine:
touch ~/.config/agent-workflow/wait-guard-off."
exit 0
