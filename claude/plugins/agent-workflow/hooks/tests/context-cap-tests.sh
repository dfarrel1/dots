#!/usr/bin/env bash
# Regression fixture for hooks/context-cap.sh: past the context cap the session is told,
# once, to write its handoff. Hermetic: a temp HOME and fixture transcripts.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; PLUGIN_ROOT="$(cd "$HERE/../.." && pwd)"
HOOK="$PLUGIN_ROOT/hooks/context-cap.sh"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
export HOME="$W/home"; mkdir -p "$HOME/.claude/lens"
unset AGENT_CONTEXT_CAP
FAILS=0; PASSES=0
expect() { local what="$1"; shift; if "$@"; then PASSES=$((PASSES+1)); else FAILS=$((FAILS+1)); echo "FAIL: $what" >&2; fi; }
DATE="$(date +%Y-%m-%d)"

# transcript <file> <input> <cache_read> <cache_creation> [<sidechain input>]: two main assistant
# messages (the newest has the given usage) and, when given, a later sidechain message.
transcript() {
  python3 - "$@" <<'PY'
import json, sys
f, i, r, c = sys.argv[1], *map(int, sys.argv[2:5])
side = int(sys.argv[5]) if len(sys.argv) > 5 else None
u = lambda i, r, c: {"input_tokens": i, "cache_read_input_tokens": r, "cache_creation_input_tokens": c, "output_tokens": 50}
with open(f, "w") as o:
    o.write(json.dumps({"type": "assistant", "message": {"id": "m1", "usage": u(1, 1000, 1)}}) + "\n")
    o.write(json.dumps({"type": "user", "message": {"content": "go"}}) + "\n")
    o.write(json.dumps({"type": "assistant", "message": {"id": "m2", "usage": u(i, r, c)}}) + "\n")
    if side is not None:
        o.write(json.dumps({"type": "assistant", "isSidechain": True, "message": {"id": "s1", "usage": u(side, 0, 0)}}) + "\n")
PY
}
run() { # run <session> <transcript> <event> [stop_hook_active]
  printf '{"session_id":"%s","transcript_path":"%s","hook_event_name":"%s","cwd":"%s","stop_hook_active":%s}' \
    "$1" "$2" "$3" "$W" "${4:-false}" | "$HOOK"
}
LINE() { echo "context is $1k: stop your background shells, then save your handoff to ~/.claude/handoffs/$2-$DATE.md as the last step, with anything those shells were waiting for, then end your turn. Keep it under 20 KB: open work, the facts it needs and the next step; name an earlier handoff, do not copy it. Once you are idle the keeper starts a fresh session from it in this pane, and it never does while a background shell runs"; }

# 1. under the cap: nothing
transcript "$W/a.jsonl" 10 150000 5000
expect "under 200k prints nothing" [ -z "$(run sa "$W/a.jsonl" UserPromptSubmit)" ]

# 2. over the cap: the one line, from the newest main message (input + cache read + cache write)
transcript "$W/b.jsonl" 2000 230000 8000 900000
OUT="$(run sb "$W/b.jsonl" UserPromptSubmit)"
expect "over 200k prints the line (got: $OUT)" [ "$OUT" = "$(LINE 240 sb)" ]
# 3. once per session
expect "second prompt prints nothing" [ -z "$(run sb "$W/b.jsonl" UserPromptSubmit)" ]
expect "Stop after it fired prints nothing" [ -z "$(run sb "$W/b.jsonl" Stop)" ]
# 4. the marker tells the keeper the session, its folder and its handoff path
M="$HOME/.claude/session-recover/context-cap/sb.json"
expect "marker written" [ -f "$M" ]
expect "marker names the handoff and folder" python3 -c "
import json,sys; d=json.load(open('$M'))
sys.exit(0 if d['handoff']=='$HOME/.claude/handoffs/sb-$DATE.md' and d['cwd']=='$W' and d['tokens']==240000 and d['session']=='sb' else 1)"

# 5. Stop: the line as a block reason, so the session acts on it before it stops
OUT="$(run sc "$W/b.jsonl" Stop)"
expect "Stop blocks with the line (got: $OUT)" python3 -c "
import json,sys; d=json.loads(sys.argv[1]); sys.exit(0 if d=={'decision':'block','reason':sys.argv[2]} else 1)" "$OUT" "$(LINE 240 sc)"
# 6. Stop that is already continuing because of a Stop hook: nothing, and nothing recorded
expect "stop_hook_active prints nothing" [ -z "$(run sd "$W/b.jsonl" Stop true)" ]
expect "stop_hook_active records nothing" [ ! -f "$HOME/.claude/session-recover/context-cap/sd.json" ]

# 7. a sidechain message (a subagent) is not the session's context
transcript "$W/c.jsonl" 10 100000 0 900000
expect "sidechain usage ignored" [ -z "$(run se "$W/c.jsonl" UserPromptSubmit)" ]

# 8. configurable: AGENT_CONTEXT_CAP sets the threshold (k or plain tokens), off disables
expect "AGENT_CONTEXT_CAP=100k fires at 100k" [ "$(AGENT_CONTEXT_CAP=100k run sf "$W/c.jsonl" UserPromptSubmit)" = "$(LINE 100 sf)" ]
expect "AGENT_CONTEXT_CAP=300000 holds at 240k" [ -z "$(AGENT_CONTEXT_CAP=300000 run sg "$W/b.jsonl" UserPromptSubmit)" ]
expect "AGENT_CONTEXT_CAP=off disables" [ -z "$(AGENT_CONTEXT_CAP=off run sh "$W/b.jsonl" UserPromptSubmit)" ]
echo '{"context_cap": "100k"}' > "$HOME/.claude/lens/config.json"
expect "context_cap in the lens config" [ "$(run si "$W/c.jsonl" UserPromptSubmit)" = "$(LINE 100 si)" ]
rm "$HOME/.claude/lens/config.json"

# 9. never fails a prompt: no transcript, bad input
expect "missing transcript prints nothing" [ -z "$(run sj "$W/none.jsonl" UserPromptSubmit)" ]
expect "bad JSON exits 0 quietly" [ -z "$(echo 'not json' | "$HOOK" 2>&1)" ]

# 10. PostToolUse on the main thread: the line as additionalContext, once per session
OUT="$(run sk "$W/b.jsonl" PostToolUse)"
expect "PostToolUse gives the line as additionalContext (got: $OUT)" python3 -c "
import json,sys; d=json.loads(sys.argv[1]); sys.exit(0 if d=={'hookSpecificOutput':{'hookEventName':'PostToolUse','additionalContext':sys.argv[2]}} else 1)" "$OUT" "$(LINE 240 sk)"
expect "PostToolUse fires once" [ -z "$(run sk "$W/b.jsonl" PostToolUse)" ]
expect "a prompt after the PostToolUse line prints nothing" [ -z "$(run sk "$W/b.jsonl" UserPromptSubmit)" ]

# 10b. a marker over a day old with no newer handoff: the keeper has given it up, so a session that is
#      still working is told again and the marker starts afresh; a newer handoff or a closed marker is left alone
D="$HOME/.claude/session-recover/context-cap"
aged() { # aged <session> <marker age h> <handoff age h> [<state>]
  python3 - "$D/$1.json" "$HOME/.claude/handoffs/$1-2026-12-03.md" "$@" <<'PY'
import json, os, sys, time
f, h, sid, ma, ha = sys.argv[1:6]
m = {"session": sid, "handoff": h, "cwd": "/x", "tokens": 1, "at": time.time() - float(ma) * 3600}
if len(sys.argv) > 6: m["state"] = sys.argv[6]
json.dump(m, open(f, "w")); open(h, "w").write("h"); t = time.time() - float(ha) * 3600; os.utime(h, (t, t))
PY
}
aged sl 30 30
expect "marker 30 h old, nothing since: told again" [ "$(run sl "$W/b.jsonl" UserPromptSubmit)" = "$(LINE 240 sl)" ]
expect "told again: the marker's time is refreshed" python3 -c "
import json,sys,time; sys.exit(0 if time.time()-json.load(open('$D/sl.json'))['at']<60 else 1)"
expect "told again once" [ -z "$(run sl "$W/b.jsonl" UserPromptSubmit)" ]
aged sm 30 1
expect "marker 30 h old, handoff an hour old: not told again" [ -z "$(run sm "$W/b.jsonl" UserPromptSubmit)" ]
aged sn 30 30 closed
expect "closed marker: not told again" [ -z "$(run sn "$W/b.jsonl" UserPromptSubmit)" ]

# 11. a subagent: its own transcript at <session>/subagents/agent-<id>.jsonl decides, and it is told
#     to report and stop, once; the keeper's folder gets no marker for it
runsub() { # runsub <session> <session transcript> <agent id> <event>
  printf '{"session_id":"%s","transcript_path":"%s","hook_event_name":"%s","cwd":"%s","agent_id":"%s","agent_type":"general-purpose"}' \
    "$1" "$2" "$4" "$W" "$3" | "$HOOK"
}
SUBLINE() { echo "context is $1k: finish the step you are on, then stop and report what you did, what you found and what is left, so the agent that started you can carry on"; }
mkdir -p "$W/s1/subagents"
transcript "$W/s1.jsonl" 10 100000 0
transcript "$W/s1/subagents/agent-ag1.jsonl" 10 1000 0 250000
transcript "$W/s1/subagents/agent-ag2.jsonl" 10 1000 0 90000
OUT="$(runsub s1 "$W/s1.jsonl" ag1 PostToolUse)"
expect "subagent over the cap is told to report and stop (got: $OUT)" python3 -c "
import json,sys; d=json.loads(sys.argv[1]); sys.exit(0 if d['hookSpecificOutput']['additionalContext']==sys.argv[2] else 1)" "$OUT" "$(SUBLINE 250)"
expect "subagent told once" [ -z "$(runsub s1 "$W/s1.jsonl" ag1 PostToolUse)" ]
expect "subagent under the cap prints nothing" [ -z "$(runsub s1 "$W/s1.jsonl" ag2 PostToolUse)" ]
expect "no keeper marker for the session" [ ! -f "$HOME/.claude/session-recover/context-cap/s1.json" ]
expect "subagent marker kept apart from the keeper's" [ -f "$HOME/.claude/session-recover/context-cap/subagents/ag1" ]
expect "subagent with no transcript prints nothing" [ -z "$(runsub s1 "$W/s1.jsonl" ag3 PostToolUse)" ]
cp "$W/s1/subagents/agent-ag1.jsonl" "$W/s1/subagents/agent-ag5.jsonl"
expect "subagent read from its own transcript_path" [ -n "$(runsub s1 "$W/s1/subagents/agent-ag5.jsonl" ag5 PostToolUse)" ]
expect "a subagent's Stop event prints nothing" [ -z "$(runsub s1 "$W/s1.jsonl" ag2 Stop)" ]

# 12. wired for UserPromptSubmit, PostToolUse and Stop
for ev in UserPromptSubmit PostToolUse Stop; do
  expect "wired on $ev" python3 -c "
import json,sys; d=json.load(open('$PLUGIN_ROOT/hooks/hooks.json'))
sys.exit(0 if any('context-cap.sh' in h['command'] for e in d['hooks']['$ev'] for h in e['hooks']) else 1)"
done

# 13. a handoff of 20 KB or more: the Stop that ends the session asks once for a shorter one, because the next
#     session reads all of it, and a lane that copies each handoff into the next fills every fresh session with it
big() { # big <session> <bytes> [<date>]: the session was told, then wrote a handoff of that size
  run "$1" "$W/b.jsonl" UserPromptSubmit > /dev/null
  head -c "$2" /dev/zero | tr '\0' x > "$HOME/.claude/handoffs/$1-${3:-$DATE}.md"
}
TRIM() { echo "your handoff ~/.claude/handoffs/$1-$DATE.md is $2 KB and the next session reads all of it: cut it to under 20 KB, keeping open work, the facts it needs and the next step. Copy the long version to ~/.claude/handoffs/full/$1-$DATE.md first and name that path in the short one"; }
big ta 64512
OUT="$(run ta "$W/b.jsonl" Stop)"
expect "a 63 KB handoff: Stop asks for a shorter one (got: $OUT)" python3 -c "
import json,sys; d=json.loads(sys.argv[1]); sys.exit(0 if d=={'decision':'block','reason':sys.argv[2]} else 1)" "$OUT" "$(TRIM ta 63)"
expect "asked once, so the session can stop" [ -z "$(run ta "$W/b.jsonl" Stop true)$(run ta "$W/b.jsonl" Stop)" ]
expect "the marker still names the handoff for the keeper" python3 -c "
import json,sys; d=json.load(open('$HOME/.claude/session-recover/context-cap/ta.json'))
sys.exit(0 if d['handoff'].endswith('/ta-$DATE.md') and not d.get('state') else 1)"
big tb 64512
expect "asked on the Stop that a Stop hook continued too" [ -n "$(run tb "$W/b.jsonl" Stop true)" ]
big tc 20000
expect "a handoff under 20 KB: nothing" [ -z "$(run tc "$W/b.jsonl" Stop)" ]
big td 64512
expect "only Stop asks" [ -z "$(run td "$W/b.jsonl" PostToolUse)" ]
run te "$W/b.jsonl" UserPromptSubmit > /dev/null
expect "no handoff yet: nothing" [ -z "$(run te "$W/b.jsonl" Stop)" ]

echo "context-cap: $PASSES passed, $FAILS failed"
[ "$FAILS" -eq 0 ]
