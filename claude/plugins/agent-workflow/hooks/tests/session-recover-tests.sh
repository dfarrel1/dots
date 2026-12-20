#!/usr/bin/env bash
# Regression fixture for bin/session-recover and bin/session-top safe defaults.
# Hermetic: a temp HOME; no terminal is opened and no claude is started (the openers are replaced).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; PLUGIN_ROOT="$(cd "$HERE/../.." && pwd)"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
export HOME="$W/home" PYTHONDONTWRITEBYTECODE=1
unset SESSION_RECOVER_OVERWATCH_DIR SESSION_TOP_REMOTE_CMD
export SESSION_RECOVER_TMUX=off  # the tmux cases (L12) turn it on with a stub tmux; no test reaches a real server
mkdir -p "$HOME/.claude/lens" "$HOME/.claude/projects/-p"

cat > "$W/t.py" <<'PY'
import glob, importlib.machinery, io, json, os, sys, time, types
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
# one keeper per computer: a second keep-names exits at start; a --once pass and this process do not count
real_run = sr.subprocess.run
def fake_ps(out):
    sr.subprocess.run = lambda *a, **k: types.SimpleNamespace(stdout=out)
fake_ps(f"{os.getpid()} python3 session-recover keep-names\n 7 python3 session-recover keep-names --once\n")
expect("keeper: itself and a --once pass are not another keeper", not sr.keeper_running())
fake_ps(f"{os.getpid()} x\n  77 /usr/bin/python3 /d/bin/session-recover keep-names\n")
expect("keeper: another keep-names is seen", sr.keeper_running())
for cmd, want in [("/usr/bin/python3 /h/dots/bin/session-recover keep-names --no-overwatch --every 60", True),
                  ("/h/dots/bin/session-recover keep-names", True),
                  ("/Library/Developer/CommandLineTools/Library/Frameworks/Python3.framework/Versions/3.9/Resources/Python.app/Contents/MacOS/Python /h/dots/bin/session-recover keep-names", True),
                  ("python3 session-recover keep-names --once", False),
                  ("/bin/bash -c sleep 75; ps | grep \"session-recover keep-names\"", False),
                  ("grep session-recover keep-names", False),
                  ("python3 /h/dots/bin/session-recover publish --loop", False)]:
    expect(f"keeper: {cmd!r} is a keeper: {want}", sr.is_keeper(cmd) == want)
sr.subprocess.run = real_run
real_kr, ticks = sr.keeper_running, []
sr.keeper_running, real_tick, sr.keeper_tick = (lambda: True), sr.keeper_tick, (lambda a: ticks.append(a))
sys.stdout = io.StringIO(); sr.cmd_keep_names(types.SimpleNamespace(once=False, every=5)); sys.stdout = sys.__stdout__
expect("keeper: a second keeper exits without a pass", ticks == [])
sr.keeper_running, sr.keeper_tick = real_kr, real_tick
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
expect("L6: starts from the old session's folder (chosen when the launcher runs)",
       f"start-dir {home}" in script and f"|| where={home}" in script)
expect("L6: recorded permission mode kept", "--permission-mode plan" in script)
expect("L6: the fresh session carries the lane name, so the bus reaches it under one address",
       "\nexport AGENT_NAME=GOAT-coordinator\n" in script)
# the account: the launcher asks for the one with the most room before it picks the start folder
expect("account: chosen before the start folder", 0 < script.find(sr.ACCOUNT_LINE) < script.find("start-dir"))
E = "e" * 8 + "-0000-0000-0000-" + "0" * 12
transcript(E)
expect("account: a resumed session chooses one too", sr.ACCOUNT_LINE in script_for(E))
def account(prints=None):
    import subprocess
    env = {k: v for k, v in os.environ.items() if k != "CLAUDE_CONFIG_DIR"}
    env["SESSION_RECOVER_ACCOUNT_CMD"] = os.path.join(home, "pick")
    if prints is None: env["SESSION_RECOVER_ACCOUNT_CMD"] += "-missing"
    else:
        with open(os.path.join(home, "pick"), "w") as f: f.write(f"#!/bin/sh\necho {prints}\n")
        os.chmod(os.path.join(home, "pick"), 0o755)
    return subprocess.run(["bash", "-c", sr.ACCOUNT_LINE + 'echo "${CLAUDE_CONFIG_DIR-unset}"'],
                          env=env, capture_output=True, text=True).stdout.strip()
other = os.path.join(home, ".claude-acct-other"); os.makedirs(other, exist_ok=True)
os.symlink(os.path.join(home, ".claude", "projects"), os.path.join(other, "projects"))
own = os.path.join(home, ".claude-acct-own"); os.makedirs(os.path.join(own, "projects"), exist_ok=True)
expect("account: the named account is used", account(other) == other)
expect("account: the default account needs no setting", account(os.path.join(home, ".claude")) == "unset")
expect("account: a folder that does not exist is ignored", account(other + "-gone") == "unset")
expect("account: no command, the default account", account() == "unset")
expect("account: an account with its own projects folder is not used", account(own) == "unset")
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
transcript(G); HG = marker(G, age=2 * 86400); open(HG, "w").write("h\n"); old(HG, 2 * 86400)
opened.clear(); sr.context_restarts(); expect("L6: stale marker ignored", not any(HG in o[0] for o in opened))
# L7: a session in a tmux or WezTerm pane is replaced in place, in one pass, once idle
inplace = []
sr.pane_name = lambda kind, pane: None  # L12 covers the window name
fail_pane = [None]
def fake_inplace(kind, pane, script, name):
    if fail_pane[0]: raise RuntimeError(fail_pane[0])
    inplace.append((kind, pane, open(script).read(), name)); return True
sr.restart_in_place = fake_inplace
sr.pane_of = lambda pid: ("tmux", "%7") if pid == 7070 else (("wezterm", "17") if pid == 1717 else (None, None))
NB, RULE = "\u276f\u00a0", "\u2500" * 60
def box(text): return f"{RULE}\n{text}\n{RULE}\n"
real_pane_text, real_last_key = sr.pane_text, sr.last_key
screen, key = [box(NB)], [0]
sr.pane_text = lambda kind, pane: sr.typed_text(screen[0])
sr.last_key = lambda kind, pane: key[0]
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
# L7e: never replaced while the operator is typing, has unsent text, or has a dialog open
def waits(): return (sr.context_restarts(), inplace == [] and state(T) is None)[1]
screen[0] = box(NB + "half a prom"); expect("L7e: unsent text: not replaced", waits())
expect("L7e: the log says why", "send or clear the text" in open(sr.CAP_LOG).read())
screen[0] = "Allow this command?\n 1. Yes\n 2. No\n"; expect("L7e: no input box on screen: not replaced", waits())
screen[0] = box(NB); key[0] = time.time() - 20; expect("L7e: a key pressed 20 s ago: not replaced", waits())
key[0] = time.time() - 600
screen[0] = box(f"\x1b[38;5;248m{NB}\x1b[2m\x1b[39mPress up to edit queued messages\x1b[0m   ")  # Claude's own dim hint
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
# the lane already runs in another live session (restarted some other way): no second successor
N2 = "d5" * 4 + "-0000-0000-0000-" + "0" * 12
transcript(N2); HN2 = marker(N2); open(HN2, "w").write("h\n"); old(HN2); sr.remember_name(N2, "lane-x")
live["e6" * 4 + "-0000-0000-0000-" + "0" * 12] = {"sessionId": "e6", "pid": 6, "status": "busy", "name": "lane-x"}
ran_cmds.clear(); opened.clear(); sr.context_restarts()
expect("L7: lane already live elsewhere: nothing started, marker closed",
       not any(c[:2] == ["tmux", "new-window"] for c in ran_cmds) and opened == [] and state(N2) == "closed")
del live["e6" * 4 + "-0000-0000-0000-" + "0" * 12]
# two gone sessions of one lane in the same pass: one successor
N3, N4 = "d6" * 4 + "-0000-0000-0000-" + "0" * 12, "d7" * 4 + "-0000-0000-0000-" + "0" * 12
for n in (N3, N4):
    transcript(n); h = marker(n); open(h, "w").write("h\n"); old(h); sr.remember_name(n, "lane-y")
ran_cmds.clear(); sr.context_restarts()
expect("L7: two markers of one lane in one pass: one new window",
       sum(c[:2] == ["tmux", "new-window"] for c in ran_cmds) == 1 and state(N3) == state(N4) == "closed")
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
# L7d: the operator's unsent draft in the old input box is carried into the fresh session's box
R = "\u2500" * 60
expect("L7d: draft read from the box, own line breaks kept",
       sr.prompt_draft(f"out\n{R} lane \u2500\n\u276f fix the\n  tab title\n{R}\n  \u23f5\u23f5 bypass\n", 118) == "fix the\ntab title")
expect("L7d: an empty box (space after the mark trimmed) is no draft", sr.prompt_draft(f"{R}\n\u276f\n{R}\n") is None)
expect("L7d: no box on screen is no draft", sr.prompt_draft("just output\n") is None)
expect("L7d: rows the box wrapped are joined with a space",
       sr.prompt_draft(f"{R}\n\u276f " + "w " * 55 + "\n  tail\n" + R, 118).endswith("w w tail"))
m7 = load("session-recover")
open(calls, "w").close()
screens = {"17": f"{R}\n\u276f keep me\n{R}\n", "42": f"{R}\n\u276f\n{R}\n"}
m7.pane_text = lambda kind, pane: screens.get(pane, "")
m7.pane_width = lambda kind, pane: 118
typed = []
expect("L7d: a color numbered 2 is not dim", sr.prompt_draft(sr.typed_text(box(NB + "\x1b[38;5;2mgreen\x1b[0m"))) == "green")
m7.type_draft = lambda kind, pane, d: typed.append((pane, d))
expect("L7d: wezterm restart with a draft", m7.restart_in_place("wezterm", "17", "/s.sh", "lead") is True)
expect("L7d: the draft is typed into the new pane, unsent", typed == [("42", "keep me")])
expect("L7d: the old pane is closed after the fresh box showed", "wezterm cli kill-pane --pane-id 17" in open(calls).read())
expect("L7d: a copy of the draft is kept", any(open(f).read() == "keep me\n"
       for f in glob.glob(os.path.join(m7.STATE, "drafts", "*lead.txt"))))
typed.clear(); screens["%7"] = f"{R}\n\u276f keep me too\n{R}\n"
expect("L7d: tmux restart with a draft", m7.restart_in_place("tmux", "%7", "/s.sh", "lead") is True)
expect("L7d: tmux types the draft into the respawned pane", typed == [("%7", "keep me too")])
# L8: a session that worked on long after its handoff is told again, not restarted from it
St = "e5" * 4 + "-0000-0000-0000-" + "0" * 12
transcript(St); tp = os.path.join(home, ".claude", "projects", "-p", St + ".jsonl")
HS = marker(St); open(HS, "w").write("h\n"); old(HS, 3 * 3600); old(tp, 120)
live[St] = {"sessionId": St, "pid": 7070, "status": "idle"}
inplace.clear(); sr.context_restarts()
expect("L8: stale handoff: not restarted", inplace == [])
expect("L8: stale handoff: marker cleared so the cap fires again", not os.path.exists(os.path.join(capdir, St + ".json")))
expect("L8: logged", "marker cleared" in open(sr.CAP_LOG).read())
# L9: a session that ran in a scratch path (temp dirs: Claude has not trusted them) restarts in its
# repository's main checkout (same origin), else in the home directory; never where the trust dialog stops it
import subprocess as sp
def git(*a, cwd=None): sp.run(["git", *a], cwd=cwd, check=True, capture_output=True)
scr = os.path.join(home, "scratch"); sr.SCRATCH_ROOTS = [os.path.realpath(scr)]
# the launchers choose their folder when they run: run them, with a claude that records where it started
os.environ["SESSION_RECOVER_SCRATCH_ROOTS"] = os.path.realpath(scr)
ran_at = os.path.join(home, "claude-ran.txt")
with open(os.path.join(bindir, "claude"), "w") as fh:
    fh.write(f'#!/bin/sh\npwd > {ran_at}\nprintf "%s\\n" "$@" >> {ran_at}\nexit 0\n')
os.chmod(os.path.join(bindir, "claude"), 0o755)
def run_script(script):
    sp.run(["bash", script], stdin=sp.DEVNULL, capture_output=True, timeout=60)
    return open(ran_at).read()
main_co = os.path.join(home, "src", "github.com", "o", "r")
os.makedirs(main_co); git("init", "-q", main_co); git("remote", "add", "origin", "https://github.com/o/r.git", cwd=main_co)
def trust(f, **dirs):
    os.makedirs(os.path.dirname(f), exist_ok=True)
    json.dump({"projects": {d: {"hasTrustDialogAccepted": v} for d, v in dirs.items()}}, open(f, "w"))
acct0 = os.path.join(home, ".claude.json")
trust(acct0, **{main_co: True, home: True})
os.makedirs(os.path.join(scr, "s1")); git("init", "-q", os.path.join(scr, "s1", "gc"))
git("remote", "add", "origin", "git@gh-alias:o/r", cwd=os.path.join(scr, "s1", "gc"))
os.makedirs(os.path.join(scr, "s2")); git("init", "-q", os.path.join(scr, "s2", "lc"))
git("remote", "add", "origin", main_co, cwd=os.path.join(scr, "s2", "lc"))
os.makedirs(os.path.join(scr, "s3")); git("init", "-q", os.path.join(scr, "s3", "x"))
git("remote", "add", "origin", "https://github.com/o/other.git", cwd=os.path.join(scr, "s3", "x"))
def cd_of(script): return f"cd {run_script(script).splitlines()[0]} || exit 1"
def fresh_cd(cwd):
    return cd_of(sr.fresh_launcher({"session": "f9" * 4 + "-0000-0000-0000-" + "0" * 12, "cwd": cwd, "handoff": "/h.md"}, "n", ""))
roots_env = os.environ.pop("SESSION_RECOVER_SCRATCH_ROOTS", None)
expect("L9: default scratch roots hold /tmp", "/tmp" in getattr(load("session-recover"), "SCRATCH_ROOTS", []))
if roots_env: os.environ["SESSION_RECOVER_SCRATCH_ROOTS"] = roots_env
expect("L9: scratch clone, remote URL: main checkout", fresh_cd(os.path.join(scr, "s1", "gc")) == f"cd {main_co} || exit 1")
expect("L9: scratch clone of a local checkout: that checkout", fresh_cd(os.path.join(scr, "s2", "lc")) == f"cd {main_co} || exit 1")
expect("L9: scratch folder, no repository: home", fresh_cd(os.path.join(scr, "s1")) == f"cd {home} || exit 1")
expect("L9: no main checkout of that origin: home", fresh_cd(os.path.join(scr, "s3", "x")) == f"cd {home} || exit 1")
expect("L9: scratch folder gone: home", fresh_cd(os.path.join(scr, "gone")) == f"cd {home} || exit 1")
expect("L9: a folder outside scratch is kept", fresh_cd(main_co) == f"cd {main_co} || exit 1")
wt = os.path.join(scr, "wt"); git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "--allow-empty", "-m", "x", cwd=main_co)
git("worktree", "add", "-q", wt, cwd=main_co)
expect("L9: scratch worktree: its main checkout", fresh_cd(wt) == f"cd {main_co} || exit 1")
# the marker's cwd is where the session was (its scratchpad); the transcript says where it started
Sx = "f8" * 4 + "-0000-0000-0000-" + "0" * 12
def started_in(sid, d):
    with open(os.path.join(home, ".claude", "projects", "-p", sid + ".jsonl"), "w") as fh:
        fh.write(json.dumps({"type": "user", "cwd": d, "message": {"content": "hi"}}) + "\n")
started_in(Sx, main_co)
mk = lambda sid, cwd: cd_of(sr.fresh_launcher({"session": sid, "cwd": cwd, "handoff": "/h.md"}, "n", ""))
expect("L9: capped in its scratchpad: restarts where it started", mk(Sx, os.path.join(scr, "s1")) == f"cd {main_co} || exit 1")
started_in(Sx, os.path.join(scr, "s3", "x"))
expect("L9: started in scratch too: cwd's main checkout", mk(Sx, os.path.join(scr, "s2", "lc")) == f"cd {main_co} || exit 1")
started_in(Sx, os.path.join(home, "gone-repo"))
expect("L9: start folder gone: home", mk(Sx, os.path.join(scr, "s1")) == f"cd {home} || exit 1")
rs = sr.launcher("c9" * 4 + "-0000-0000-0000-" + "0" * 12, os.path.join(scr, "s1", "gc"), False, "/k.txt")
expect("L9: a resume moves the same way", cd_of(rs) == f"cd {main_co} || exit 1")
expect("L9: the trust dialog is never answered for it", all(".claude.json" not in open(x).read() and "send-keys" not in open(x).read() for x in (rs,)))
# L10: a restart starts at the top of a repository trusted on every account (Claude reads trust from each
# account's .claude.json; inside a git repository only records from the folder up to its top count)
docs = os.path.join(home, ".cache", "docs", "gc"); os.makedirs(os.path.join(docs, "ops", "console"))
git("init", "-q", docs); git("remote", "add", "origin", "git@gh-alias:o/r.git", cwd=docs)
expect("L10: untrusted clone outside scratch, in a subfolder: the trusted checkout of that origin",
       fresh_cd(os.path.join(docs, "ops", "console")) == f"cd {main_co} || exit 1")
os.makedirs(os.path.join(main_co, "ops", "x"))
expect("L10: subfolder of a trusted repository: its top", fresh_cd(os.path.join(main_co, "ops", "x")) == f"cd {main_co} || exit 1")
expect("L10: old folder gone: a trusted folder", fresh_cd(os.path.join(home, "gone", "deep")) == f"cd {home} || exit 1")
trust(acct0, **{main_co: True, home: False})  # like account gov: home is not trusted
expect("L10: an account that does not trust home: a folder it trusts",
       fresh_cd(os.path.join(home, "gone", "deep")) == f"cd {main_co} || exit 1")
expect("L10: an untrusted folder under a distrusted home is not used",
       fresh_cd(os.path.join(home, ".cache", "docs")) == f"cd {main_co} || exit 1")
trust(acct0, **{main_co: True, home: True})
before = {f: open(f).read() for f in [acct0]}
fs = run_script(sr.fresh_launcher({"session": "f7" * 4 + "-0000-0000-0000-" + "0" * 12,
                                   "cwd": os.path.join(docs, "ops", "console"), "handoff": "/h.md"}, "n", ""))
expect("L10: the prompt names the old folder", os.path.join(docs, "ops", "console") in fs.split("\n", 1)[1])
fs = run_script(sr.fresh_launcher({"session": "f6" * 4 + "-0000-0000-0000-" + "0" * 12, "cwd": main_co, "handoff": "/h.md"}, "n", ""))
expect("L10: not moved: the prompt is the handoff prompt alone", "previous session" not in fs)
open(os.path.join(home, "k.txt"), "w").write("kick")
rk = run_script(sr.launcher("c8" * 4 + "-0000-0000-0000-" + "0" * 12, os.path.join(docs, "ops", "console"), True,
                            os.path.join(home, "k.txt")))
expect("L10: a resume that moves names the old folder in its kick",
       "kick" in rk and os.path.join(docs, "ops", "console") in rk.split("\n", 1)[1])
expect("L10: .claude.json is only read", {f: open(f).read() for f in [acct0]} == before)
# the account is picked after the launcher has cleared CLAUDE_CONFIG_DIR, and can change later: every account
# must trust the folder. A second account, like gov, trusts main_co only; a .lock folder is not an account.
other = os.path.join(home, "src", "github.com", "o", "other"); os.makedirs(other); git("init", "-q", other)
acct_g = os.path.join(home, ".claude-acct-g", ".claude.json")
trust(acct0, **{main_co: True, home: True, other: True})
trust(acct_g, **{main_co: True})
trust(os.path.join(home, ".claude-acct-g.lock", ".claude.json"), **{main_co: False})
os.symlink(os.path.join(home, ".claude", "projects"), os.path.join(home, ".claude-acct-g", "projects"))
# an account with its own projects folder (gov) is never started on, so its trust table does not count
acct_own = os.path.join(home, ".claude-acct-own2", ".claude.json")
trust(acct_own, **{})
os.makedirs(os.path.join(home, ".claude-acct-own2", "projects"), exist_ok=True)
gone = os.path.join(home, "gone", "deep")
expect("L11: home trusted on the default account only: the folder both trust", fresh_cd(gone) == f"cd {main_co} || exit 1")
expect("L11: a repository trusted on the default account only is not used", fresh_cd(other) == f"cd {main_co} || exit 1")
os.environ["CLAUDE_CONFIG_DIR"] = os.path.dirname(acct_g)
expect("L11: the same when the launcher inherits the second account", fresh_cd(gone) == f"cd {main_co} || exit 1")
trust(acct0, **{main_co: True}); trust(acct_g, **{main_co: True, home: True})
expect("L11: the same when only the second account trusts home", fresh_cd(gone) == f"cd {main_co} || exit 1")
del os.environ["CLAUDE_CONFIG_DIR"]
trust(acct0, **{main_co: True, home: True, other: True}); trust(acct_g, **{main_co: True, home: True, other: True})
expect("L11: an account with its own projects folder does not hold the start back", fresh_cd(other) == f"cd {other} || exit 1")
trust(acct0, **{main_co: True, home: True, other: True}); trust(acct_g, **{main_co: True})
# gh picks its login from the current folder, so a moved session is told to work from the lane's own folder
sub = os.path.join(docs, "ops", "console")
fs = run_script(sr.fresh_launcher({"session": "f5" * 4 + "-0000-0000-0000-" + "0" * 12, "cwd": sub, "handoff": "/h.md"}, "n", ""))
expect("L11: the prompt says to work in the old folder, named in full, gh included",
       f"Work in {sub}" in fs and f"cd {sub}" in fs and "gh" in fs.split(f"Work in {sub}", 1)[-1])
# the folder and the note come from one start-dir run
sr_calls = os.path.join(home, "start-dir-calls.txt")
real = sr.sys.executable
wrap = os.path.join(bindir, "py-count")
with open(wrap, "w") as fh: fh.write(f'#!/bin/sh\necho x >> {sr_calls}\nexec {real} "$@"\n')
os.chmod(wrap, 0o755); sr.sys.executable = wrap
fs = run_script(sr.fresh_launcher({"session": "f4" * 4 + "-0000-0000-0000-" + "0" * 12, "cwd": sub, "handoff": "/h.md"}, "n", ""))
sr.sys.executable = real
expect("L11: start-dir runs once per launch", len(open(sr_calls).read().split()) == 1 and sub in fs)
# L12: a lane with an old marker that writes a new handoff is restarted from it; a marker nobody touched is not
sr.no_iterm = lambda: False
sr.pane_of = lambda pid: ("tmux", "%9") if pid == 9090 else (None, None)
H30 = 30 * 3600
def aged(ch, handoff_secs, at=H30):
    sid = ch * 4 + "-0000-0000-0000-" + "0" * 12
    transcript(sid); old(os.path.join(home, ".claude", "projects", "-p", sid + ".jsonl"), min(handoff_secs, H30))
    h = marker(sid, age=at); open(h, "w").write("h\n"); old(h, handoff_secs)
    live[sid] = {"sessionId": sid, "pid": 9090, "status": "idle", "name": "Your predecessor, session x"}
    return sid, h
def restarts():
    inplace.clear(); sr.restart_in_place = fake_inplace; sr.context_restarts(); return list(inplace)
A1, h1 = aged("a7", 600)
got = restarts()
expect("L12: marker 30 h old, handoff written again: restarted", len(got) == 1 and h1 in got[0][2] and state(A1) == "closed")
A2, h2 = aged("a8", H30)
expect("L12: marker 30 h old, nothing new: skipped", restarts() == [] and state(A2) is None)
h2b = h2.replace("2026-12-03", "2026-12-05"); open(h2b, "w").write("new\n"); old(h2b)
old(os.path.join(home, ".claude", "projects", "-p", A2 + ".jsonl"), 600)
got = restarts()
expect("L12: a new handoff under another date: restarted from the new file", len(got) == 1 and h2b in got[0][2] and h2 not in got[0][2])
A3, h3 = aged("a9", 600); live[A3]["status"] = "shell"
expect("L12: a background shell still running: not restarted", restarts() == [] and state(A3) is None)
live.pop(A3); os.remove(os.path.join(capdir, A3 + ".json"))
A4, h4 = aged("aa", 600); live.pop(A4); opened.clear()
expect("L12: marker 30 h old, new handoff, session gone (restarted by hand): not opened a second time",
       restarts() == [] and opened == [] and state(A4) is None)
os.remove(os.path.join(capdir, A4 + ".json"))
# the window keeps its name: a fake tmux holds one window's name and answers as tmux does
win = os.path.join(home, "win.txt"); auto = os.path.join(home, "auto.txt")
with open(os.path.join(bindir, "tmux"), "w") as fh:
    fh.write(f'''#!/bin/sh
case "$1" in
  display-message) echo "$(cat {auto}) $(cat {win})";;
  rename-window) printf %s "$4" > {win};;
esac
exit 0
''')
def in_window(ch, name, automatic="0"):
    open(win, "w").write(name); open(auto, "w").write(automatic)
    fresh = load("session-recover"); sr.pane_name = getattr(fresh, "pane_name", None); sr.restart_in_place = fresh.restart_in_place
    sid, h = aged(ch, 600, at=900); sr.context_restarts()
    script = open(os.path.join(sr.STATE, f"fresh-{sid}.sh")).read()
    return open(win).read(), script
w, script = in_window("b7", "capacity")
expect(f"L12: a named window keeps its name (got {w!r})", w == "capacity")
expect("L12: the fresh session is started with that name", "claude --name capacity " in script)
w, _ = in_window("b8", "DOCS-CTA lane in goatbuilder")
expect(f"L12: a window name with spaces is kept as it is (got {w!r})", w == "DOCS-CTA lane in goatbuilder")
w, _ = in_window("b9", "claude", automatic="1")
expect(f"L12: a name tmux chose itself is not a lane name: the session's name (got {w!r})", w == "Your predecessor, session x")
# the keeper runs it on every tick
ran = []
sr.context_restarts = lambda: ran.append(1)
sr.keeper_tick(types.SimpleNamespace(no_overwatch=True)); expect("L6: keeper tick runs the restarts", ran == [1])

# L13: tmux server "claude" (a stub tmux logs its calls and answers list-sessions / list-clients)
tcalls = os.path.join(home, "tmux-calls.txt")
with open(os.path.join(bindir, "tmux"), "w") as fh:
    fh.write(f'''#!/bin/sh
echo "tmux $*" >> {tcalls}
for a in "$@"; do case "$a" in
  list-sessions) printf '0\\tclaude-aaa-1\\tlead\\n1\\tclaude-bbb-2\\tdocs\\n0\\tclaude-ccc-3\\t\\n'; exit 0;;
  list-clients) printf '/dev/ttys004 /dev/ttys009\\n'; exit 0;;
esac; done
exit 0
''')
os.chmod(os.path.join(bindir, "tmux"), 0o755)
t13 = load("session-recover")
expect("L13: SESSION_RECOVER_TMUX=off: a tab runs the script itself", t13.term_argv("/s.sh", "lead", "x") == ["/bin/bash", "-l", "/s.sh"])
os.environ["SESSION_RECOVER_TMUX"] = "on"
argv = t13.term_argv("/s.sh", "lead", "a.b:c")
expect(f"L13: on: the tab starts a session on the tmux server claude (got {argv})",
       argv[:5] == [os.path.join(bindir, "tmux"), "-L", "claude", "-f", t13.TMUX_CONF] and argv[5:6] == ["new-session"]
       and argv[-5:] == ["-n", "lead", "/bin/bash", "-l", "/s.sh"])
expect(f"L13: the tmux session name has no . or : (got {argv[7]})", argv[7].startswith("claude-a-b-c-") and not set(".:") & set(argv[7]))
expect("L13: the settings file ships beside bin/", os.path.isfile(t13.TMUX_CONF))
set_cfg({"tmux": False})
expect("L13: \"tmux\": false in the config turns it off", t13.term_argv("/s.sh", "lead", "x")[0] == "/bin/bash")
set_cfg({})
sys.stdout = io.StringIO()
try: specs = t13.plan_open([f"{A}|tab|-"], os.path.join(home, "k.txt"))
finally: sys.stdout = sys.__stdout__
expect("L13: open puts the resumed session in tmux", specs and "new-session" in specs[0][0]
       and specs[0][0][-1] == os.path.join(t13.STATE, f"resume-{A}.sh") and specs[0][1] == "tab")
expect("L13: reattach finds only the detached sessions, named by window",
       t13.detached_tmux() == [("claude-aaa-1", "lead"), ("claude-ccc-3", "claude-ccc-3")])
expect("L13: a tab attached to tmux is followed to its pane's tty", t13.tmux_client_panes() == {"ttys004": "ttys009"})
open(tcalls, "w").close()
expect("L13: a session on the claude server restarts in its own pane", t13.restart_in_place("tmux-claude", "%3", "/s.sh", "lead") is True)
got = open(tcalls).read()
expect(f"L13: respawn-pane and rename-window go to the claude server (got {got!r})",
       "-L claude" in got and "respawn-pane -k -t %3 /bin/bash -l /s.sh" in got and "rename-window -t %3 lead" in got)
open(calls, "w").close()
t13.restart_in_place("wezterm", "17", "/s.sh", "lead")
expect("L13: a WezTerm restart comes back inside tmux", "spawn --pane-id 17 -- " + os.path.join(bindir, "tmux") + " -L claude" in open(calls).read())
os.environ["SESSION_RECOVER_TMUX"] = "off"
print(f"{passes} passed, {fails} failed")
sys.exit(1 if fails else 0)
PY
python3 "$W/t.py" "$PLUGIN_ROOT"
