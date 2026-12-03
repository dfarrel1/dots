#!/usr/bin/env bash
# Regression fixture for bin/session-recover and bin/session-top safe defaults.
# Hermetic: a temp HOME; no terminal is opened and no claude is started (the openers are replaced).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; PLUGIN_ROOT="$(cd "$HERE/../.." && pwd)"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
export HOME="$W/home" PYTHONDONTWRITEBYTECODE=1
unset SESSION_RECOVER_OVERWATCH_DIR SESSION_TOP_REMOTE_CMD
mkdir -p "$HOME/.claude/lens" "$HOME/.claude/projects/-p"

cat > "$W/t.py" <<'PY'
import importlib.machinery, io, json, os, sys, types
root, home = sys.argv[1], os.environ["HOME"]
def load(name):
    import importlib.util
    loader = importlib.machinery.SourceFileLoader(name.replace("-", "_"), os.path.join(root, "bin", name))
    mod = importlib.util.module_from_spec(importlib.util.spec_from_loader(loader.name, loader))
    loader.exec_module(mod)
    return mod
sr = load("session-recover")
fails = passes = 0
def expect(what, ok):
    global fails, passes
    if ok: passes += 1
    else: fails += 1; print("FAIL:", what)
cfg = os.path.join(home, ".claude", "lens", "config.json")
def set_cfg(d): json.dump(d, open(cfg, "w"))
sr.live_sessions = lambda: {}
sr.registry_cwd = lambda: {}

def transcript(sid, mode=None):
    lines = [{"type": "user", "cwd": home, "message": {"content": "hi"}, **({"permissionMode": mode} if mode else {})}]
    with open(os.path.join(home, ".claude", "projects", "-p", sid + ".jsonl"), "w") as f:
        for l in lines: f.write(json.dumps(l) + "\n")
def script_for(sid, **kw):
    sys.stdout = io.StringIO()
    try: sr.plan_open([f"{sid}|tab|kick"], os.path.join(home, "k.txt"), **kw)
    finally: sys.stdout = sys.__stdout__
    return open(os.path.join(sr.STATE, f"resume-{sid}.sh")).read()

A, B = "a" * 8 + "-0000-0000-0000-" + "0" * 12, "b" * 8 + "-0000-0000-0000-" + "0" * 12
transcript(A); transcript(B, "plan")
s = script_for(A)
expect("L2: no skip flag by default", "--dangerously-skip-permissions" not in s and "--permission-mode" not in s)
expect("L2: kick without --kick resumes idle", "k.txt" not in s)
expect("L2: recorded permission mode is kept", "--permission-mode plan" in script_for(B))
expect("L2: --skip-permissions opts in", "--dangerously-skip-permissions" in script_for(A, skip=True))
expect("L2: --kick sends the prompt", "k.txt" in script_for(A, allow_kick=True))
transcript(B, "default")
expect("L2: 'default' mode adds no flag", "--permission-mode" not in script_for(B))
transcript(B, "x; rm -rf ~")
expect("L2: unknown mode is never written", "rm -rf" not in script_for(B))

# L3: Overwatch is opt-in; the keeper respawns it only while enabled; disable wins over config
calls = []
sr.overwatch_open = lambda force=False: calls.append(force) or False
sr.overwatch_running = lambda: False
sr.keep_names_once = lambda *a, **k: 0
sr.publish_once = lambda *a, **k: 0
tick = types.SimpleNamespace(no_overwatch=False)
set_cfg({})
sr.keeper_tick(tick); expect("L3: keeper does not open Overwatch by default", calls == [])
sys.stdout = io.StringIO(); sr.cmd_overwatch(types.SimpleNamespace(action="enable")); sys.stdout = sys.__stdout__
calls.clear(); sr.keeper_tick(tick); expect("L3: keeper reopens Overwatch once enabled", calls == [False])
sys.stdout = io.StringIO(); sr.cmd_overwatch(types.SimpleNamespace(action="disable")); sys.stdout = sys.__stdout__
calls.clear(); sr.keeper_tick(tick); expect("L3: keeper never reopens after disable", calls == [])
set_cfg({"overwatch": True})
calls.clear(); sr.keeper_tick(tick); expect("L3: disable wins over the config key", calls == [])
os.remove(sr.OVERWATCH_CLOSED)
calls.clear(); sr.keeper_tick(tick); expect("L3: config key enables", calls == [False])
sys.stdout = io.StringIO(); sr.cmd_overwatch(types.SimpleNamespace(action="close")); sys.stdout = sys.__stdout__
expect("L3: close is an alias of disable", not sr.overwatch_enabled())

# L4 + L2: Overwatch folder and permissions
set_cfg({})
s = open(sr.write_overwatch_script()).read()
d = os.path.join(home, ".claude", "overwatch")
expect("L4: Overwatch defaults to ~/.claude/overwatch", f"cd {d} " in s and os.path.isdir(d))
expect("L2: Overwatch has no skip flag by default", "--dangerously-skip-permissions" not in s)
os.environ["SESSION_RECOVER_OVERWATCH_DIR"] = os.path.join(home, "ow")
expect("L4: env override", f"cd {home}/ow " in open(sr.write_overwatch_script()).read())
del os.environ["SESSION_RECOVER_OVERWATCH_DIR"]
set_cfg({"skip_permissions": True, "overwatch_dir": "~/ow2"})
s = open(sr.write_overwatch_script()).read()
expect("L2: skip_permissions config opts Overwatch in", "--dangerously-skip-permissions" in s)
expect("L4: overwatch_dir config", f"cd {home}/ow2 " in s)

# L5: session-top remote command
st = load("session-top")
set_cfg({})
c = st.remote_cmd("h")
expect("L5: default prefers session-top on the remote PATH", "command -v session-top" in c and "dfarrel1" not in c.split("else")[0])
set_cfg({"remote_cmd": "my-top --json"}); expect("L5: remote_cmd string", st.remote_cmd("h") == "my-top --json")
set_cfg({"remote_cmd": {"h": "x --json"}}); expect("L5: remote_cmd per host", st.remote_cmd("h") == "x --json" and "command -v" in st.remote_cmd("other"))
os.environ["SESSION_TOP_REMOTE_CMD"] = "env-cmd"; expect("L5: env override", st.remote_cmd("h") == "env-cmd")
# L6: context cap. The hook leaves a marker; the keeper starts a fresh session from the handoff in a
# tab with the same name, and closes the old session's tab only once that session is idle.
import time as _t
set_cfg({})
opened, closed = [], []
sr.open_tab = lambda script, name: opened.append((open(script).read(), name)) or True
close_ok = [True]
sr.close_tab = lambda pid: closed.append(pid) or close_ok[0]
live = {}
sr.live_sessions = lambda: live
capdir = os.path.join(sr.STATE, "context-cap"); os.makedirs(capdir, exist_ok=True)
def marker(sid, age=0):
    h = os.path.join(home, ".claude", "handoffs", f"{sid}-2026-12-03.md")
    json.dump({"session": sid, "handoff": h, "cwd": home, "tokens": 240000, "at": _t.time() - age}, open(os.path.join(capdir, sid + ".json"), "w"))
    return h
def old(path, secs=600):
    os.utime(path, (_t.time() - secs, _t.time() - secs))
def state(sid):
    return json.load(open(os.path.join(capdir, sid + ".json"))).get("state")
C = "c" * 8 + "-0000-0000-0000-" + "0" * 12
transcript(C, "plan"); old(os.path.join(home, ".claude", "projects", "-p", C + ".jsonl"))
sr.remember_name(C, "GOAT coordinator")
H = marker(C)
live[C] = {"sessionId": C, "pid": 4242, "status": "idle"}
sr.context_restarts(); expect("L6: no handoff yet: nothing opened", opened == [] and closed == [])
os.makedirs(os.path.dirname(H), exist_ok=True); open(H, "w").write("handoff\n"); old(H)
live[C]["status"] = "busy"
sr.context_restarts(); expect("L6: old session busy: nothing opened", opened == [])
live[C]["status"] = "idle"
sr.context_restarts()
expect("L6: idle with a handoff: one fresh session opened", len(opened) == 1)
script, name = opened[0] if opened else ("", "")
expect("L6: same tab name", name == "GOAT coordinator")
expect("L6: fresh session (not --resume) told to read the handoff", "--resume" not in script and H in script and "claude" in script)
expect("L6: started in the old session's folder", f"cd {home}" in script)
expect("L6: recorded permission mode kept", "--permission-mode plan" in script)
expect("L6: old tab closed once idle", closed == [4242] and state(C) == "closed")
sr.context_restarts(); expect("L6: done once", len(opened) == 1 and closed == [4242])
# the old session turns busy again before it can be closed: the new one is not opened twice, the close waits
D = "d" * 8 + "-0000-0000-0000-" + "0" * 12
transcript(D); old(os.path.join(home, ".claude", "projects", "-p", D + ".jsonl"))
HD = marker(D); open(HD, "w").write("h\n"); old(HD)
live[D] = {"sessionId": D, "pid": 5151, "status": "idle"}
close_ok[0] = False; opened.clear(); closed.clear()
sr.context_restarts(); expect("L6: close refused: state stays opened", len(opened) == 1 and state(D) == "opened")
live[D]["status"] = "busy"; close_ok[0] = True; closed.clear()
sr.context_restarts(); expect("L6: busy old session is not closed", closed == [] and len(opened) == 1)
live[D]["status"] = "idle"
sr.context_restarts(); expect("L6: closed when idle, never reopened", closed == [5151] and len(opened) == 1 and state(D) == "closed")
# a transcript still being written is not idle, whatever the registry says
E = "e" * 8 + "-0000-0000-0000-" + "0" * 12
transcript(E); HE = marker(E); open(HE, "w").write("h\n"); old(HE)
live[E] = {"sessionId": E, "pid": 6161, "status": "idle"}
opened.clear(); sr.context_restarts(); expect("L6: transcript written in the last minute: wait", opened == [])
# the old session already gone: open the fresh one, nothing to close
F = "f" * 8 + "-0000-0000-0000-" + "0" * 12
transcript(F); HF = marker(F); open(HF, "w").write("h\n"); old(HF)
live.pop(E); opened.clear(); closed.clear()
sr.context_restarts()
expect("L6: dead old session: fresh one opened, nothing closed", any(HF in o[0] for o in opened) and closed == [] and state(F) == "closed")
# a marker over a day old is left alone
G = "a1" * 4 + "-0000-0000-0000-" + "0" * 12
transcript(G); HG = marker(G, age=2 * 86400); open(HG, "w").write("h\n"); old(HG)
opened.clear(); sr.context_restarts(); expect("L6: stale marker ignored", not any(HG in o[0] for o in opened))
# the keeper runs it on every tick
ran = []
sr.context_restarts = lambda: ran.append(1)
sr.keeper_tick(types.SimpleNamespace(no_overwatch=True)); expect("L6: keeper tick runs the restarts", ran == [1])
print(f"{passes} passed, {fails} failed")
sys.exit(1 if fails else 0)
PY
python3 "$W/t.py" "$PLUGIN_ROOT"
