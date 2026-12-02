#!/usr/bin/env bash
# UserPromptSubmit hook (always on, advisory) — context budget. Reads the last
# assistant usage in the session transcript; context = input + cache_read +
# cache_creation tokens. Adds one line to the turn:
#   above AGENT_CONTEXT_BUDGET_WARN (default 150000):
#     "context <N>k: plan a handoff"
#   above AGENT_CONTEXT_BUDGET_HANDOFF (default 200000), or once the session is
#   older than AGENT_CONTEXT_BUDGET_HOURS (default 24):
#     "context <N>k: write a handoff now and restart fresh"
# Never blocks: any error means no output and exit 0.
# Off switch: AGENT_CONTEXT_BUDGET=off.

trap 'exit 0' ERR
set +e

[ "${AGENT_CONTEXT_BUDGET:-on}" = off ] && exit 0
command -v jq >/dev/null 2>&1 || exit 0

WARN="${AGENT_CONTEXT_BUDGET_WARN:-150000}"
HANDOFF="${AGENT_CONTEXT_BUDGET_HANDOFF:-200000}"
HOURS="${AGENT_CONTEXT_BUDGET_HOURS:-24}"
case "$WARN$HANDOFF$HOURS" in *[!0-9]*) exit 0 ;; esac

TRANSCRIPT="$(jq -r '.transcript_path // empty' 2>/dev/null)"
[ -n "$TRANSCRIPT" ] && [ -f "$TRANSCRIPT" ] || exit 0

# Last main-thread assistant entry that carries usage; malformed lines are skipped.
N="$(tail -n 400 "$TRANSCRIPT" 2>/dev/null | jq -R -r '
  fromjson? | select(.type == "assistant" and (.isSidechain | not) and .message.usage != null)
  | .message.usage | ((.input_tokens // 0) + (.cache_read_input_tokens // 0) + (.cache_creation_input_tokens // 0))
' 2>/dev/null | tail -n 1)"
case "$N" in '' | *[!0-9]*) exit 0 ;; esac

# Session age from the first timestamp in the transcript.
FIRST="$(head -n 50 "$TRANSCRIPT" 2>/dev/null | jq -R -r '
  fromjson? | .timestamp // empty | sub("\\.[0-9]+"; "") | fromdateiso8601
' 2>/dev/null | head -n 1)"
AGE_H=0
case "$FIRST" in '' | *[!0-9]*) ;; *) AGE_H=$(( ($(date -u +%s) - FIRST) / 3600 )) ;; esac

K=$(( N / 1000 ))
if [ "$N" -gt "$HANDOFF" ] || [ "$AGE_H" -ge "$HOURS" ]; then
  echo "context ${K}k: write a handoff now and restart fresh"
elif [ "$N" -gt "$WARN" ]; then
  echo "context ${K}k: plan a handoff"
fi
exit 0
