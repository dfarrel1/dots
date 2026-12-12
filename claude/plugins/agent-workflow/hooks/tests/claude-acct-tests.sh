#!/usr/bin/env bash
# Regression fixture for agent-tools/bin/claude-acct-watch (choice of account, limit detection) and the
# SessionStart hook session-start-account.sh. Hermetic: a temp HOME with fake account folders and a fake usage
# cache; no claude process, no usage read.
set -euo pipefail

. "$(dirname "$0")/fixture.sh"
WATCH="$(cd "$PLUGIN_ROOT/../../../agent-tools/bin" && pwd)/claude-acct-watch"
HOOK="$HOOKS/session-start-account.sh"
[ -x "$WATCH" ] && [ -x "$HOOK" ] || { echo "ERROR: watcher or hook not executable" >&2; exit 2; }

FAILS=0; PASSES=0
expect() { local what="$1"; shift; if "$@"; then PASSES=$((PASSES + 1)); else FAILS=$((FAILS + 1)); echo "FAIL: $what" >&2; fi; }

export HOME="$FIX_ROOT/home" CLAUDE_ACCT_NO_COLLECT=1; mkdir -p "$HOME/.claude/lens/accounts" "$HOME/.claude-acct-a" "$HOME/.claude-acct-b" "$HOME/.config/agent-bus"
echo "machine: testbox" > "$HOME/.config/agent-bus/config.yaml"
NOW="$(date +%s)"
cache() {  # cache <default%> <a%> <b%>  (a value of x means unreadable)
  python3 - "$@" "$NOW" > "$HOME/.claude/lens/accounts/testbox.json" <<'EOF'
import json, sys
*p, now = sys.argv[1:]; now = float(now)
def acct(n, v):
    if v == "x": return {"name": n, "usage": {"ok": False, "error": "timed out"}}
    return {"name": n, "usageAt": now, "usage": {"ok": True, "limits": [{"short": "week", "pct": float(v), "resetAt": now + 86400}]}}
print(json.dumps({"machine": "testbox", "at": now, "accounts": [acct("default", p[0]), acct("a", p[1]), acct("b", p[2])]}))
EOF
}
pick() { "$WATCH" pick "$@" 2>/dev/null || echo NONE; }

cache 50 20 30
expect "lowest load wins with no previous choice" [ "$(pick)" = a ]
expect "an excluded account is left out" [ "$(pick --exclude a)" = b ]
cache 100 100 100
expect "no account under 100: pick fails" [ "$(pick)" = NONE ]
cache 50 x 30
expect "an unreadable account is not chosen" [ "$(pick)" = b ]

# the written choice sticks until the threshold
cache 50 20 30; "$WATCH" >/dev/null 2>&1 <<<"" || true
expect "best.json names the lowest" [ "$(jq -r .best "$HOME/.claude/lens/accounts/best.json")" = a ]
cache 50 80 10; CLAUDE_ACCT_THRESHOLD=90 "$WATCH" >/dev/null 2>&1 || true
expect "the choice stays under the threshold" [ "$(jq -r .best "$HOME/.claude/lens/accounts/best.json")" = a ]
cache 50 95 10; CLAUDE_ACCT_THRESHOLD=90 "$WATCH" >/dev/null 2>&1 || true
expect "the choice moves at the threshold" [ "$(jq -r .best "$HOME/.claude/lens/accounts/best.json")" = b ]

# limit detection from a transcript
SID=11111111-2222-3333-4444-555555555555
P="$HOME/.claude-acct-a/projects/-tmp-x"; mkdir -p "$P/$SID/subagents"
ts() { python3 -c "import datetime,sys;print(datetime.datetime.fromtimestamp(float(sys.argv[1]),datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z'))" "$1"; }
echo "{\"type\":\"user\",\"timestamp\":\"$(ts "$NOW")\"}" > "$P/$SID.jsonl"
expect "no limit line: no hit" bash -c "! '$WATCH' limit-hit '$HOME/.claude-acct-a' $SID $((NOW - 60))"
echo "{\"type\":\"assistant\",\"isApiErrorMessage\":true,\"apiError\":\"usage_limit_reached\",\"timestamp\":\"$(ts "$NOW")\"}" > "$P/$SID/subagents/agent-x.jsonl"
expect "a subagent's limit line is a hit" "$WATCH" limit-hit "$HOME/.claude-acct-a" "$SID" $((NOW - 60))
expect "a limit line before the start is not a hit" bash -c "! '$WATCH' limit-hit '$HOME/.claude-acct-a' $SID $((NOW + 60))"

# the hook: silent when fine, a line when over the threshold, a resume line outside the launcher
cache 50 95 10; CLAUDE_ACCT_THRESHOLD=90 "$WATCH" >/dev/null 2>&1 || true
out="$(echo '{"session_id":"s1"}' | CLAUDE_ACCT_LAUNCHER=1 CLAUDE_CONFIG_DIR="$HOME/.claude-acct-b" "$HOOK")"
expect "hook silent on an account with room" [ -z "$out" ]
out="$(echo '{"session_id":"s1"}' | CLAUDE_ACCT_LAUNCHER=1 CLAUDE_CONFIG_DIR="$HOME/.claude-acct-a" "$HOOK")"
expect "hook names the next account over the threshold" bash -c "jq -e '.systemMessage | test(\"moves this session to b\")' <<<'$out' >/dev/null"
out="$(echo '{"session_id":"s1"}' | env -u CLAUDE_ACCT_LAUNCHER -u CLAUDE_CONFIG_DIR "$HOOK")"
expect "hook gives the resume line outside the launcher" bash -c "jq -e '.systemMessage | test(\"claude-acct --resume s1\")' <<<'$out' >/dev/null"

echo "claude-acct: $PASSES passed, $FAILS failed"
[ "$FAILS" -eq 0 ]
