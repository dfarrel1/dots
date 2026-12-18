#!/usr/bin/env bash
# UserPromptSubmit, PostToolUse and Stop hook: the context cap. Every call re-reads the whole
# context, so a long session's cost per call grows with it.
#
# Main thread: past the cap (default 200k tokens) the session is told once, in one line, to write a
# handoff; session-recover's keeper then starts a fresh session from that handoff in the same tab and
# closes the old one once it is idle. PostToolUse reaches a session that runs for hours without a
# prompt or a stop, such as a lead or a loop.
#
# Subagent (PostToolUse with an agent_id): a subagent cannot hand off and be restarted, so past the cap
# it is told once to finish the step it is on, report and stop; the agent that started it carries on.
# Its context is read from its own transcript, <session>/subagents/agent-<agent_id>.jsonl beside the
# session's; its marker is ~/.claude/session-recover/context-cap/subagents/<agent_id>, which the
# keeper never reads.
#
# Context = input + cache read + cache write of the newest assistant message of that thread.
# Threshold: AGENT_CONTEXT_CAP (200k, 150000, ...; off disables), else "context_cap" in
# ~/.claude/lens/config.json, else 200k. On Stop the line is a block reason, so the session acts
# on it before stopping; a Stop already continued by a Stop hook is left alone. On PostToolUse the
# line is additionalContext, read with the tool result.
# The marker ~/.claude/session-recover/context-cap/<session>.json records that it fired and is
# what the keeper reads. The keeper gives a marker up a day after the session was told or last wrote a
# handoff; a session still working past the cap then is told again, with a fresh marker.
# A handoff of 20 KB or more is sent back once, on the Stop after it was written: the next session reads
# all of it, and a lane that copies each handoff into the next one starts every session fuller than the last.
# Never fails a prompt or a tool call: any error exits 0 silently.
exec python3 -c '
import glob, json, os, re, sys, time
HANDOFF_KB = 20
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
def context(path, side=False):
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
        if d.get("type") != "assistant" or bool(d.get("isSidechain")) != side or not u:
            continue
        return sum(int(u.get(k) or 0) for k in ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"))
    return 0
def given_up(marker, sid):
    m = json.load(open(marker))
    if m.get("state"):
        return False
    files = glob.glob(os.path.expanduser(f"~/.claude/handoffs/{sid}-*.md"))
    return time.time() - max([float(m.get("at") or 0), *map(os.path.getmtime, files)]) > 86400
def too_long(marker, sid):
    """The line that asks, once, for a shorter handoff; None when it is short enough, missing or asked for already."""
    m = json.load(open(marker))
    files = glob.glob(os.path.expanduser(f"~/.claude/handoffs/{sid}-*.md"))
    if m.get("state") or m.get("asked_shorter") or not files:
        return None
    f = max(files, key=os.path.getmtime)
    size = os.path.getsize(f)
    if size < HANDOFF_KB * 1024:
        return None
    m["asked_shorter"] = size
    json.dump(m, open(marker, "w"))
    name = os.path.basename(f)
    return (f"your handoff ~/.claude/handoffs/{name} is {size // 1024} KB and the next session reads all of it: cut it to "
            f"under {HANDOFF_KB} KB, keeping open work, the facts it needs and the next step. Copy the long version to "
            f"~/.claude/handoffs/full/{name} first and name that path in the short one")
try:
    hin = json.load(sys.stdin)
    limit = cap()
    sid, path, event = hin.get("session_id") or "", hin.get("transcript_path") or "", hin.get("hook_event_name") or ""
    agent = hin.get("agent_id") or ""
    if not limit or not sid or not path or "/" in sid or "/" in agent:
        sys.exit(0)
    mdir = os.path.expanduser("~/.claude/session-recover/context-cap")
    if event == "Stop" and not agent and os.path.exists(os.path.join(mdir, sid + ".json")):
        line = too_long(os.path.join(mdir, sid + ".json"), sid)
        if line:
            print(json.dumps({"decision": "block", "reason": line}))
            sys.exit(0)
    if event == "Stop" and hin.get("stop_hook_active"):
        sys.exit(0)
    if agent:
        if event != "PostToolUse":
            sys.exit(0)
        marker = os.path.join(mdir, "subagents", agent)
        if os.path.exists(marker):
            sys.exit(0)
        sub = os.path.join(path[:-len(".jsonl")] if path.endswith(".jsonl") else path, "subagents", f"agent-{agent}.jsonl")
        if not os.path.exists(sub) and os.path.basename(path) == f"agent-{agent}.jsonl":
            sub = path  # transcript_path already names the subagent transcript
        n = context(sub, side=True)
        if n < limit:
            sys.exit(0)
        os.makedirs(os.path.dirname(marker), exist_ok=True)
        open(marker, "w").write(str(n))
        line = (f"context is {round(n / 1000)}k: finish the step you are on, then stop and report what you did, "
                "what you found and what is left, so the agent that started you can carry on")
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext": line}}))
        sys.exit(0)
    marker = os.path.join(mdir, sid + ".json")
    if os.path.exists(marker) and not given_up(marker, sid):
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
    line = (f"context is {round(n / 1000)}k: stop your background shells, then save your handoff to "
            f"~/.claude/handoffs/{sid}-{date}.md as the last step, with anything those shells were waiting for, then end "
            f"your turn. Keep it under {HANDOFF_KB} KB: open work, the facts it needs and the next step; name an earlier "
            "handoff, do not copy it. Once you are idle the keeper starts a fresh session from it in this pane, and it never does "
            "while a background shell runs")
    if event == "Stop":
        print(json.dumps({"decision": "block", "reason": line}))
    elif event == "PostToolUse":
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext": line}}))
    else:
        print(line)
except SystemExit:
    raise
except Exception:
    pass
' 2>/dev/null
