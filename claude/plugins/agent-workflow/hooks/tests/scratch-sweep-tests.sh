#!/usr/bin/env bash
# Regression fixture for bin/scratch-sweep and hooks/scratch-sweep-hook.sh.
# Hermetic: a temp root and a temp transcripts dir, never the real ones.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; PLUGIN_ROOT="$(cd "$HERE/../.." && pwd)"
TOOL="$PLUGIN_ROOT/bin/scratch-sweep"; HOOK="$PLUGIN_ROOT/hooks/scratch-sweep-hook.sh"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
export CLAUDE_CODE_TMPDIR="$W/tmp" CLAUDE_CONFIG_DIR="$W/cfg"
unset AGENT_SCRATCH_STALE_HOURS AGENT_SCRATCH_REMOVE_ON_END AGENT_SCRATCH_SWEEP
ROOT="$W/tmp/claude-$(id -u)"; PROJ="-proj"
OLD=11111111-1111-1111-1111-111111111111; NEW=22222222-2222-2222-2222-222222222222; ME=33333333-3333-3333-3333-333333333333
LIVE=44444444-4444-4444-4444-444444444444; REG=55555555-5555-5555-5555-555555555555; DAY=66666666-6666-6666-6666-666666666666
for s in $OLD $NEW $ME $LIVE $REG $DAY; do mkdir -p "$ROOT/$PROJ/$s/scratchpad"; head -c 2048 /dev/zero > "$ROOT/$PROJ/$s/scratchpad/f"; done
mkdir -p "$W/cfg/projects/$PROJ"
for s in $OLD $NEW $ME $LIVE $REG $DAY; do touch "$W/cfg/projects/$PROJ/$s.jsonl"; done
touch -t 202001010000 "$W/cfg/projects/$PROJ/$OLD.jsonl" "$W/cfg/projects/$PROJ/$ME.jsonl" \
  "$W/cfg/projects/$PROJ/$LIVE.jsonl" "$W/cfg/projects/$PROJ/$REG.jsonl"
# DAY was last active 24 h ago: over the old 12 h default, under the 72 h one.
touch -t "$(python3 -c 'import time; print(time.strftime("%Y%m%d%H%M", time.localtime(time.time()-24*3600)))')" \
  "$W/cfg/projects/$PROJ/$DAY.jsonl"
# LIVE is idle but has a running process that names it; REG is idle but registered to a live pid.
bash -c "exec -a 'sleeper-$LIVE' sleep 300" & LIVE_PID=$!
mkdir -p "$W/cfg/sessions"; printf '{"pid":%s,"sessionId":"%s"}' "$$" "$REG" > "$W/cfg/sessions/$$.json"
trap 'kill "$LIVE_PID" 2>/dev/null; rm -rf "$W"' EXIT
FAILS=0; PASSES=0
expect() { local what="$1"; shift; if "$@"; then PASSES=$((PASSES+1)); else FAILS=$((FAILS+1)); echo "FAIL: $what" >&2; fi; }
J() { printf '{"session_id":"%s","transcript_path":"%s/cfg/projects/%s/%s.jsonl"}' "$1" "$W" "$PROJ" "$1"; }

# 1. dry run removes nothing
"$TOOL" stale --hours 12 >/dev/null; expect "dry run keeps the idle session" [ -d "$ROOT/$PROJ/$OLD" ]
# 2. start hook removes the idle session, keeps the active one and the current one even when idle
J $ME | "$HOOK" start >/dev/null
expect "idle session removed" [ ! -d "$ROOT/$PROJ/$OLD" ]
expect "active session kept" [ -d "$ROOT/$PROJ/$NEW" ]
expect "current session kept though idle" [ -d "$ROOT/$PROJ/$ME" ]
expect "idle session with a live process kept" [ -d "$ROOT/$PROJ/$LIVE" ]
expect "idle session registered to a live pid kept" [ -d "$ROOT/$PROJ/$REG" ]
expect "24 h idle kept under the 72 h default" [ -d "$ROOT/$PROJ/$DAY" ]
# 3. prompt hook is silent when disk is fine and the dir is small
out="$(J $ME | AGENT_SCRATCH_DISK_MIN_GB=0 "$HOOK" prompt)"; expect "prompt silent under thresholds" [ -z "$out" ]
# 4. prompt hook warns over the self limit, with valid hook JSON, then throttles
out="$(J $ME | AGENT_SCRATCH_DISK_MIN_GB=0 AGENT_SCRATCH_SELF_MAX_GB=0 "$HOOK" prompt)"
ok_json() { printf '%s' "$out" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert "Scratch space" in d["hookSpecificOutput"]["additionalContext"]'; }
expect "prompt warns over the self limit" ok_json
out="$(J $ME | AGENT_SCRATCH_DISK_MIN_GB=0 AGENT_SCRATCH_SELF_MAX_GB=0 "$HOOK" prompt)"
expect "second warning throttled" [ -z "$out" ]
# 5. end hook is off by default; opted in, it removes the session's own dir and nothing else
J $ME | "$HOOK" end; sleep 0.5
expect "end removal off by default" [ -d "$ROOT/$PROJ/$ME" ]
J $ME | AGENT_SCRATCH_REMOVE_ON_END=on "$HOOK" end; for _ in 1 2 3 4 5 6 7 8 9 10; do [ -d "$ROOT/$PROJ/$ME" ] || break; sleep 0.2; done
expect "own dir removed at end" [ ! -d "$ROOT/$PROJ/$ME" ]
expect "other session untouched at end" [ -d "$ROOT/$PROJ/$NEW" ]
# 6. opt-out
J $NEW | AGENT_SCRATCH_SWEEP=off AGENT_SCRATCH_REMOVE_ON_END=on "$HOOK" end; sleep 0.5
expect "AGENT_SCRATCH_SWEEP=off does nothing" [ -d "$ROOT/$PROJ/$NEW" ]
# 7. a non-session directory under the project is never touched
mkdir -p "$ROOT/$PROJ/not-a-session"; touch -t 202001010000 "$ROOT/$PROJ/not-a-session"
"$TOOL" stale --hours 0 --apply >/dev/null; expect "non-session dir untouched" [ -d "$ROOT/$PROJ/not-a-session" ]

echo "$PASSES passed, $FAILS failed"; [ "$FAILS" = 0 ]
