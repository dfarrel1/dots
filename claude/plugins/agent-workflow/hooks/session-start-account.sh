#!/usr/bin/env bash
# SessionStart hook: say which Claude account this session runs on, but only when that matters. Silent unless
# the account is at or over the claude-acct threshold, or the session was not started by claude-acct while
# several accounts exist (then a usage limit stops it instead of moving it). Reads the watcher's choice,
# ~/.claude/lens/accounts/best.json (agent-tools/bin/claude-acct-watch); no usage read of its own.
BEST="$HOME/.claude/lens/accounts/best.json"
[ -f "$BEST" ] || exit 0
command -v jq >/dev/null 2>&1 || exit 0
sid="$(jq -r '.session_id // empty' 2>/dev/null)"
case "${CLAUDE_CONFIG_DIR%/}" in
  ""|"$HOME/.claude") cur=default ;;
  "$HOME"/.claude-acct-*) cur="${CLAUDE_CONFIG_DIR#"$HOME"/.claude-acct-}"; cur="${cur%/}" ;;
  *) exit 0 ;;
esac
read -r best load th <<EOF
$(jq -r --arg c "$cur" '[(.best // "none"), ((.loads[$c] // -1) | floor | tostring), (.threshold | floor | tostring)] | join(" ")' "$BEST" 2>/dev/null)
EOF
[ -n "${th:-}" ] || exit 0
msg=""
if [ "${CLAUDE_ACCT_LAUNCHER:-}" != 1 ]; then
  msg="Account $cur, started without claude-acct: a usage limit will stop this session. To move it then: claude-acct --resume ${sid:-<id>}"
elif [ "$load" -ge "$th" ] && [ "$best" != "$cur" ] && [ "$best" != none ]; then
  msg="Account $cur is at ${load}%; claude-acct moves this session to $best when $cur hits its limit."
fi
[ -n "$msg" ] || exit 0
jq -cn --arg m "$msg" '{systemMessage:$m}'
