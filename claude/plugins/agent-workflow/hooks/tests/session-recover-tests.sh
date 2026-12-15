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
sr.pane_of = lambda pid: (None, None)  # L6 covers the iTerm2 path; L7 the panes
sr.no_iterm = lambda: False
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
# L7: a session in a tmux or WezTerm pane is replaced in place, in one pass, once idle
inplace = []
fail_pane = [None]
def fake_inplace(kind, pane, script, name):
    if fail_pane[0]: raise RuntimeError(fail_pane[0])
    inplace.append((kind, pane, open(script).read(), name)); return True
sr.restart_in_place = fake_inplace
sr.pane_of = lambda pid: ("tmux", "%7") if pid == 7070 else (("wezterm", "17") if pid == 1717 else (None, None))
T = "b2" * 4 + "-0000-0000-0000-" + "0" * 12
transcript(T); old(os.path.join(home, ".claude", "projects", "-p", T + ".jsonl"))
HT = marker(T); open(HT, "w").write("h\n"); old(HT)
live[T] = {"sessionId": T, "pid": 7070, "status": "busy"}
opened.clear(); closed.clear()
sr.context_restarts(); expect("L7: busy: not restarted", inplace == [])
mk = json.load(open(os.path.join(capdir, T + ".json")))
expect("L7: the marker says what it waits for", mk.get("waiting") == "idle")
live[T]["status"] = "idle"
fail_pane[0] = "no server running"
sr.context_restarts(); expect("L7: a failed respawn leaves the marker told", state(T) is None and inplace == [])
log = open(sr.CAP_LOG).read()
expect("L7: the failure is logged with its reason", "no server running" in log)
fail_pane[0] = None
sr.context_restarts()
expect("L7: idle in a tmux pane: respawned in place", len(inplace) == 1 and inplace[0][:2] == ("tmux", "%7") and HT in inplace[0][2])
mk = json.load(open(os.path.join(capdir, T + ".json")))
expect("L7: closed in one pass, via tmux, no iTerm2 tab", mk.get("state") == "closed" and mk.get("via") == "tmux" and opened == [] and closed == [])
sr.context_restarts(); expect("L7: done once", len(inplace) == 1)
Wz = "c3" * 4 + "-0000-0000-0000-" + "0" * 12
transcript(Wz); old(os.path.join(home, ".claude", "projects", "-p", Wz + ".jsonl"))
HW = marker(Wz); open(HW, "w").write("h\n"); old(HW)
live[Wz] = {"sessionId": Wz, "pid": 1717, "status": "idle"}
sr.context_restarts(); expect("L7: idle in a WezTerm pane: replaced in place", inplace[-1][:2] == ("wezterm", "17") and state(Wz) == "closed")
# no pane and no iTerm2 (Linux): a new tmux window
ran_cmds = []
class FakeSub:
    def __init__(self, real): self.real = real
    def run(self, cmd, **kw):
        ran_cmds.append(cmd)
        return types.SimpleNamespace(returncode=0, stdout="", stderr="")
    def __getattr__(self, a): return getattr(self.real, a)
real_sub = sr.subprocess
sr.subprocess = FakeSub(real_sub); sr.no_iterm = lambda: True
N = "d4" * 4 + "-0000-0000-0000-" + "0" * 12
transcript(N); HN = marker(N); open(HN, "w").write("h\n"); old(HN)
opened.clear(); sr.context_restarts()
expect("L7: gone, no iTerm2: a new tmux window", any(c[:3] == ["tmux", "new-window", "-d"] for c in ran_cmds) and opened == [] and state(N) == "closed")
sr.subprocess = real_sub; sr.no_iterm = lambda: False
# restart_in_place drives the real commands: fake tmux and wezterm on PATH record their arguments
bindir = os.path.join(home, "fakebin"); os.makedirs(bindir, exist_ok=True)
calls = os.path.join(home, "calls.txt")
for tool, out in (("tmux", ""), ("wezterm", "42")):
    with open(os.path.join(bindir, tool), "w") as fh:
        fh.write(f"#!/bin/sh\necho {tool} \"$@\" >> {calls}\n" + (f"[ \"$2\" = spawn ] && echo {out}\n" if out else "") + "exit 0\n")
    os.chmod(os.path.join(bindir, tool), 0o755)
os.environ["PATH"] = bindir + os.pathsep + os.environ["PATH"]
sr.restart_in_place = load("session-recover").restart_in_place
expect("L7: tmux respawn-pane", sr.restart_in_place("tmux", "%7", "/s.sh", "lead") is True)
expect("L7: wezterm spawn, title, kill", sr.restart_in_place("wezterm", "17", "/s.sh", "lead") is True)
got = open(calls).read()
expect("L7: tmux respawned the pane with the script", "tmux respawn-pane -k -t %7 /bin/bash -l /s.sh" in got and "tmux rename-window -t %7 lead" in got)
expect("L7: wezterm opened the script beside the old pane, named it, closed the old pane",
       "wezterm cli spawn --pane-id 17 -- /bin/bash -l /s.sh" in got and "wezterm cli set-tab-title --pane-id 42 lead" in got and "wezterm cli kill-pane --pane-id 17" in got)
# L8: a session that worked on long after its handoff is told again, not restarted from it
St = "e5" * 4 + "-0000-0000-0000-" + "0" * 12
transcript(St); tp = os.path.join(home, ".claude", "projects", "-p", St + ".jsonl")
HS = marker(St); open(HS, "w").write("h\n"); old(HS, 3 * 3600); old(tp, 120)
live[St] = {"sessionId": St, "pid": 7070, "status": "idle"}
inplace.clear(); sr.context_restarts()
expect("L8: stale handoff: not restarted", inplace == [])
expect("L8: stale handoff: marker cleared so the cap fires again", not os.path.exists(os.path.join(capdir, St + ".json")))
expect("L8: logged", "marker cleared" in open(sr.CAP_LOG).read())
# L9: a session on another account (CLAUDE_CONFIG_DIR=~/.claude-acct-travel) restarts on that account
acct = os.path.join(home, ".claude-acct-travel")
def travel_transcript(sid, mode=None):
    d = os.path.join(acct, "projects", "-p"); os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, sid + ".jsonl"), "w") as f:
        f.write(json.dumps({"type": "user", "cwd": home, "message": {"content": "hi"}, **({"permissionMode": mode} if mode else {})}) + "\n")
    return os.path.join(d, sid + ".jsonl")
def exports_after_unset(s):
    i, j = s.find("unset"), s.find(f"export CLAUDE_CONFIG_DIR={acct}\n")
    return 0 <= i < j
Tr = "f6" * 4 + "-0000-0000-0000-" + "0" * 12
tt = travel_transcript(Tr, "plan"); old(tt)
expect("L9: session_transcript finds a transcript in another account", sr.session_transcript(Tr) == tt)
HTr = marker(Tr); open(HTr, "w").write("h\n"); old(HTr)
mk = json.load(open(os.path.join(capdir, Tr + ".json"))); mk["transcript"] = tt
json.dump(mk, open(os.path.join(capdir, Tr + ".json"), "w"))
s = open(sr.fresh_launcher(mk, "lane", "")).read()
expect("L9: fresh session exports the cap record's account after clearing CLAUDE*", exports_after_unset(s))
live[Tr] = {"sessionId": Tr, "pid": 7070, "status": "idle"}
sr.restart_in_place = fake_inplace
inplace.clear(); sr.context_restarts()
expect("L9: in-place restart keeps the account and the permission mode",
       len(inplace) == 1 and exports_after_unset(inplace[0][2]) and "--permission-mode plan" in inplace[0][2])
live.pop(Tr)
expect("L9: resume script exports the account", exports_after_unset(script_for(Tr)))
# an account whose projects folder links to ~/.claude/projects: the cap record still names the account,
# and the lookup lists each transcript once at its real path; a <name>.lock folder is not an account
linked = os.path.join(home, ".claude-acct-army"); os.makedirs(linked)
os.symlink(os.path.join(home, ".claude", "projects"), os.path.join(linked, "projects"))
os.makedirs(os.path.join(home, ".claude-acct-army.lock", "projects", "-p"))
real_a = os.path.join(home, ".claude", "projects", "-p", A + ".jsonl")
open(os.path.join(home, ".claude-acct-army.lock", "projects", "-p", A + ".jsonl"), "w").write(open(real_a).read())
expect("L9: linked account and .lock folder: one transcript, its real path", sr.session_transcript(A) == real_a
       and sum(p.endswith(A + ".jsonl") for p in sr.transcripts(os.path.join("*", "*.jsonl"))) == 1)
s = open(sr.fresh_launcher({"session": A, "handoff": "h", "transcript": os.path.join(linked, "projects", "-p", A + ".jsonl")}, "a", "")).read()
expect("L9: linked account: the cap record's path keeps it", f"export CLAUDE_CONFIG_DIR={linked}\n" in s)
# the launch scripts' account lines, run by bash with a fake chooser: what CLAUDE_CONFIG_DIR ends up as
def account_after(script, chooser_out=None):
    lines = script.split("\n")
    i = next(k for k, l in enumerate(lines) if l.startswith("for v in"))
    body = "\n".join(l for l in lines[i:] if "CLAUDE_CONFIG_DIR" in l or l.startswith("for v in"))
    cmd = os.path.join(home, "chooser"); open(cmd, "w").write("#!/bin/sh\n" + (f"echo {chooser_out}\n" if chooser_out else "exit 1\n")); os.chmod(cmd, 0o755)
    env = dict(os.environ, SESSION_RECOVER_ACCOUNT_CMD=cmd, CLAUDE_CONFIG_DIR="/stale")
    return real_sub.run(["bash", "-c", body + '\necho "${CLAUDE_CONFIG_DIR-}"'], capture_output=True, text=True, env=env).stdout.strip()
roomy = os.path.join(home, ".claude-acct-roomy"); os.makedirs(roomy)
s_linked = s
s_home = open(sr.fresh_launcher({"session": A, "handoff": "h", "transcript": os.path.join(home, ".claude", "projects", "-p", A + ".jsonl")}, "a", "")).read()
expect("L9: linked account: starts on the account the chooser names", account_after(s_linked, roomy) == roomy)
expect("L9: linked account: chooser fails, keeps the account it ran on", account_after(s_linked) == linked)
expect("L9: own projects folder: stays on its account whatever the chooser says", account_after(script_for(Tr), roomy) == acct)
expect("L9: ~/.claude session: chooser's account, else the default", account_after(s_home, roomy) == roomy and account_after(s_home) == ""
       and account_after(script_for(A), roomy) == roomy)
expect("L9: chooser prints a missing folder: not used", account_after(s_linked, os.path.join(home, "nope")) == linked)
expect("L9: overwatch starts on the chooser's account", account_after(open(sr.write_overwatch_script()).read(), roomy) == roomy)
# the keeper runs it on every tick
ran = []
sr.context_restarts = lambda: ran.append(1)
sr.keeper_tick(types.SimpleNamespace(no_overwatch=True)); expect("L6: keeper tick runs the restarts", ran == [1])
print(f"{passes} passed, {fails} failed")
sys.exit(1 if fails else 0)
PY
python3 "$W/t.py" "$PLUGIN_ROOT"
