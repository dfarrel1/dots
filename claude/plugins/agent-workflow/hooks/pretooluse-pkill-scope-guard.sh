#!/usr/bin/env bash
# PreToolUse hook — refuse a pkill or killall whose target can be another session's
# process on a shared host, and ask for the same kill scoped to this session.
#
# Many sessions of one user share a host. `pkill -x sleep`, `pkill -f 'sleep 3300'`,
# `pkill -f scratchpad/watch.sh` or `pkill -f 'go test ./...'` end the matching
# processes of every session, not only the caller's: background watchers exit 144,
# a step that follows a sleep runs early, another lane's test run dies mid-way.
# (19 Dec 2026 on workhorse: three sessions did this in one day and warned the
# bus afterwards.)
#
# Refuses (Bash tool), for each pkill / killall in the command:
#   a target that is the sleep program in any form: `killall sleep`, `pkill sleep`,
#     `pkill -x sleep`, `pkill -f 'sleep 3300'`, `pkill -f '^sleep 30$'`
#   a bare program name shared by every session: bash, sh, python, python3, node,
#     cargo, go, gh, ssh, script, tail, watch, inotifywait, docker, cat
#   a -f pattern with no directory of its own: `pkill -f watch-prs.sh`,
#     `pkill -f 'cargo test -p goatbuilder'`, `pkill -f scratchpad/watch.sh`
#     (a bare `scratchpad/` is every session's scratch, not one session's)
# Allows: `pkill -P <pid>`, a numeric target, a -f pattern that names a directory
#   (`/tmp/claude-1000/s/<id>/scratchpad/watch.sh`, `~/.cache/<lane>/watch.sh`,
#   `$S/watch.sh`, `fm-drift/watch-bus.sh`), and `kill <pid>`.
#
# On by default. Off:
#   AGENT_PKILL_SCOPE_GUARD=off in the environment, or
#   touch "${XDG_CONFIG_HOME:-$HOME/.config}/agent-workflow/pkill-scope-guard-off", or
#   pkill_scope_guard: off in the repo's .claude/agent-workflow.yaml.
# Single-shot override in the command string: AGENT_ALLOW_BROAD_PKILL=1 <command>
#
# Fails open: no jq, unreadable input or any error allows the call.
# Input: JSON on stdin (Claude Code PreToolUse schema). Output: a deny decision or nothing.

set -uo pipefail

command -v jq >/dev/null 2>&1 || exit 0

# shellcheck source=lib.sh
. "$(dirname "$0")/lib.sh" 2>/dev/null || exit 0

INPUT="$(cat)" || exit 0

[ "$(printf '%s' "$INPUT" | jq -r '.tool_name // empty' 2>/dev/null)" = "Bash" ] || exit 0
CMD="$(printf '%s' "$INPUT" | jq -r '.tool_input.command // empty' 2>/dev/null)" || exit 0
[ -n "$CMD" ] || exit 0

GUARD="$(aw_env AGENT_PKILL_SCOPE_GUARD AGENT_PKILL_SCOPE_GUARD "")"
if [ -z "$GUARD" ]; then
  if [ -f "${XDG_CONFIG_HOME:-$HOME/.config}/agent-workflow/pkill-scope-guard-off" ]; then
    GUARD=off
  else
    GUARD="$(aw_get pkill_scope_guard on 2>/dev/null || echo on)"
  fi
fi
[ "$GUARD" = off ] && exit 0

aw_cmd_has_override AGENT_ALLOW_BROAD_PKILL AGENT_ALLOW_BROAD_PKILL "$CMD" && exit 0

printf '%s' "$CMD" | grep -qE '(^|[^[:alnum:]_./-])(pkill|killall)([[:space:]]|$)' || exit 0

# Keep only the pkill/killall invocations: one per line, flags and target, up to
# the next command separator.
INVOCATIONS="$(printf '%s\n' "$CMD" \
  | tr '\n' ' ' \
  | sed -E 's/(^|[;&|]|then |do |else )/\n/g' \
  | grep -E '(^|[^[:alnum:]_./-])(pkill|killall)([[:space:]]|$)' \
  | sed -E 's/^.*(^|[^[:alnum:]_./-])(pkill|killall)([[:space:]]|$)/\2 /')"
[ -n "$INVOCATIONS" ] || exit 0

SHARED_NAMES='sleep|bash|sh|zsh|python|python3|node|cargo|go|gh|ssh|script|tail|watch|inotifywait|docker|cat'

# deny_for <invocation> — prints a reason and returns 0 when the kill is broad.
deny_for() {
  local inv="$1" target="" fflag=0 first second pathword dir
  # children of one pid: scoped
  printf '%s' "$inv" | grep -qE '(^|[[:space:]])(-P|--parent)([[:space:]=]|$)' && return 1
  # drop the flags that take an argument (-u "$USER", -u $(id -u), -s 9) and redirections
  inv="$(printf '%s' "$inv" | sed -E 's/ -(u|U|g|G|t|s|-signal|-uid|-euid)(=| +)("[^"]*"|'"'"'[^'"'"']*'"'"'|\$\([^)]*\)|[^ ]+)//g; s/ [0-9]*[<>]&?[^ ]*//g')"
  printf '%s' "$inv" | grep -qE '(^|[[:space:]])(-f|--full|-[a-zA-Z]*f[a-zA-Z]*)([[:space:]]|$)' && fflag=1
  # the pattern: the first quoted string, else the last word that is not a flag
  target="$(printf '%s' "$inv" | grep -oE '"[^"]*"|'"'"'[^'"'"']*'"'"'' | head -1 | sed -E 's/^.//; s/.$//')"
  if [ -z "$target" ]; then
    local tok
    # shellcheck disable=SC2086
    set -- $inv
    shift
    for tok in "$@"; do
      case "$tok" in -*) ;; *) target="$tok" ;; esac
    done
  fi
  target="${target%%)}"; target="${target%%)}"
  [ -n "$target" ] || return 1
  case "$target" in
    *[!0-9]*) ;;
    *) return 1 ;;                              # a pid
  esac
  # shellcheck disable=SC2086
  set -- $target
  first="${1:-}"; second="${2:-}"
  # sleep, in any form
  if printf '%s' "$first" | grep -qE '^\^?(/usr/bin/|/bin/)?sleep$'; then
    printf '%s' "the target is the sleep program (${target}): it ends every session's sleep on this host"
    return 0
  fi
  if [ "$fflag" = 1 ]; then
    # The program or script word (the first or second word) must carry a directory
    # of this session's own. A bare "scratchpad/" is every session's scratch.
    pathword=""
    case "$first" in */*) pathword="$first" ;; esac
    [ -z "$pathword" ] && case "$second" in */*) pathword="$second" ;; esac
    if [ -n "$pathword" ]; then
      dir="${pathword#^}"; dir="${dir%/*}"
      case "$dir" in
        .|..|"") ;;
        scratchpad) ;;
        *[0-9][0-9][0-9][0-9]/scratchpad|*\$*/scratchpad|*~*/scratchpad) return 1 ;;
        */scratchpad) ;;
        *) return 1 ;;
      esac
    fi
    printf '%s' "the -f pattern '${target}' names no directory of this session: it matches the same script or command in every session"
    return 0
  fi
  if printf '%s' "$first" | grep -qE "^(${SHARED_NAMES})$"; then
    printf '%s' "'${first}' is a program every session runs"
    return 0
  fi
  return 1
}

while IFS= read -r inv; do
  [ -n "$inv" ] || continue
  if reason="$(deny_for "$inv")"; then
    aw_deny "pkill-scope guard: ${reason}. Kill only what this session started: the pid you recorded (kill \$(cat \"\$S/watch.pid\")), its children (pkill -P <pid>), or a -f pattern that names your own directory (pkill -f \"\$S/watch.sh\", pkill -f \"\$HOME/.cache/<lane>/watch.sh\"). Override once with AGENT_ALLOW_BROAD_PKILL=1 in the command; off with AGENT_PKILL_SCOPE_GUARD=off."
    exit 0
  fi
done <<< "$INVOCATIONS"

exit 0
