#!/usr/bin/env bash
# UserPromptSubmit and Stop hook: the context cap. Every call re-reads the whole context, so a
# long session's cost per call grows with it. Past the cap (default 200k tokens) the session is
# told once, in one line, to write a handoff; session-recover's keeper then starts a fresh session
# from that handoff in the same tab and closes the old one once it is idle.
#
# Context = input + cache read + cache write of the newest main-thread assistant message.
# Threshold: AGENT_CONTEXT_CAP (200k, 150000, ...; off disables), else "context_cap" in
# ~/.claude/lens/config.json, else 200k. On Stop the line is a block reason, so the session acts
# on it before stopping; a Stop already continued by a Stop hook is left alone.
# The marker ~/.claude/session-recover/context-cap/<session>.json records that it fired and is
# what the keeper reads. Never fails a prompt: any error exits 0 silently.
exec python3 -c '
import json, os, re, sys, time
def cap():
    v = os.environ.get("AGENT_CONTEXT_CAP")
    if v is None:
        try:
            v = json.load(open(os.path.expanduser("~/.claude/lens/config.json"))).get("context_cap")
        except Exception:
            v = None
    if v is None or str(v).strip() == "":
        return 200000
    v = str(v).strip().lower()
    if v in ("off", "0", "false", "no", "none"):
        return 0
    m = re.fullmatch(r"(\d+(?:\.\d+)?)\s*([km]?)", v)
    if not m:
        return 200000
    return int(float(m.group(1)) * {"": 1, "k": 1000, "m": 1000000}[m.group(2)])
def context(path):
    with open(path, "rb") as f:
        f.seek(0, 2)
        size = f.tell()
        f.seek(max(0, size - 4 * 1024 * 1024))
        lines = f.read().decode("utf-8", "replace").splitlines()
    for line in reversed(lines):
        if "\"usage\"" not in line:
            continue
        try:
            d = json.loads(line)
        except Exception:
            continue
        u = (d.get("message") or {}).get("usage")
        if d.get("type") != "assistant" or d.get("isSidechain") or not u:
            continue
        return sum(int(u.get(k) or 0) for k in ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"))
    return 0
try:
    hin = json.load(sys.stdin)
    limit = cap()
    sid, path, event = hin.get("session_id") or "", hin.get("transcript_path") or "", hin.get("hook_event_name") or ""
    if not limit or not sid or not path or "/" in sid or (event == "Stop" and hin.get("stop_hook_active")):
        sys.exit(0)
    mdir = os.path.expanduser("~/.claude/session-recover/context-cap")
    marker = os.path.join(mdir, sid + ".json")
    if os.path.exists(marker):
        sys.exit(0)
    n = context(path)
    if n < limit:
        sys.exit(0)
    date = time.strftime("%Y-%m-%d")
    handoff = os.path.expanduser(f"~/.claude/handoffs/{sid}-{date}.md")
    os.makedirs(mdir, exist_ok=True)
    os.makedirs(os.path.dirname(handoff), exist_ok=True)
    json.dump({"session": sid, "handoff": handoff, "cwd": hin.get("cwd") or "", "tokens": n,
               "transcript": path, "at": time.time()}, open(marker, "w"))
    line = f"context is {round(n / 1000)}k: write your handoff to ~/.claude/handoffs/{sid}-{date}.md now; the keeper restarts you from it"
    print(json.dumps({"decision": "block", "reason": line}) if event == "Stop" else line)
except SystemExit:
    raise
except Exception:
    pass
' 2>/dev/null
