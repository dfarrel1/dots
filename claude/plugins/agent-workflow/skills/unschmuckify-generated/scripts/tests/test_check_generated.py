#!/usr/bin/env python3
"""Tests for scripts/check-generated. Run: python3 scripts/tests/test_check_generated.py (stdlib only, exit 1 on failure)."""
import importlib.util
import os
import re
import subprocess
import sys
import time
from importlib.machinery import SourceFileLoader

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = os.path.normpath(os.path.join(HERE, "..", ".."))
CHECK = os.path.join(SKILL, "scripts", "check-generated")
FIX = os.path.join(HERE, "fixtures")


def load(name, path):
    loader = SourceFileLoader(name, path)
    spec = importlib.util.spec_from_loader(name, loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


gen = load("check_generated", CHECK)
failures = []


def expect(cond, msg):
    if not cond:
        failures.append(msg)


def run(args, text=None, env=None):
    e = dict(os.environ)
    e.pop("UNSCHMUCKIFY", None)
    e.pop("DIFF_LINES", None)
    e.update(env or {})
    return subprocess.run([sys.executable, CHECK] + args, input=text, capture_output=True, text=True, env=e)


# 1. Fixtures: every bad one is flagged by its rule (FAIL or WARN, as the catalog says); every good one has no FAIL.
n = real = 0
files = set()
prose = gen.prose_checker()
with open(os.path.join(FIX, "index.tsv"), encoding="utf-8") as f:
    for line in f:
        if line.startswith("#") or not line.strip():
            continue
        name, kind, diff, rule, origin = line.rstrip("\n").split("\t")
        text = open(os.path.join(FIX, name), encoding="utf-8").read()
        hits, _ = gen.check(text, kind, None if diff == "-" else int(diff))
        hits += gen.prose_fails(prose, text)
        got = {h[2] for h in hits}
        fails = {h[2] for h in hits if h[1] == gen.FAIL}
        if name not in files:
            files.add(name)
            real += origin.startswith("from ")
        n += 1
        if rule == "-":
            expect(not fails, f"good fixture {name} FAILED {sorted(fails)}")
        else:
            expect(rule in got, f"bad fixture {name} missed {rule} (got {sorted(got) or 'nothing'})")
expect(len(files) >= 20, f"only {len(files)} fixture files")
expect(real * 2 > len(files), f"only {real} of {len(files)} fixtures are real")

# 2. Every rule has a catalog entry; every catalog entry is a rule or marked manual.
catalog = open(os.path.join(SKILL, "references", "catalog.md"), encoding="utf-8").read()
entries = dict(re.findall(r"^### ([a-z-]+):[^\n]*?\*\(([^)]*)\)\*", catalog, re.M))
for rid in gen.RULE_IDS:
    expect(rid in entries, f"rule {rid} has no '### {rid}' entry in catalog.md")
for rid, sev in entries.items():
    expect(rid in gen.RULE_IDS or sev == "manual", f"catalog entry {rid} is neither a rule nor manual")
expect(all(u in catalog for u in ("keepachangelog.com", "conventionalcommits.org", "eng-practices",
                                  "submitting-patches", "docs.github.com")), "catalog Sources section incomplete")

# 3. (a) UNSCHMUCKIFY=off skips without reading any file; on and final-only check as normal.
r = run(["/nonexistent/file.md"], env={"UNSCHMUCKIFY": "off"})
expect(r.returncode == 0 and r.stdout.strip() == "check-generated: skipped (UNSCHMUCKIFY=off)",
       f"UNSCHMUCKIFY=off did not skip: {r.returncode} {r.stdout!r}")
for mode in ("on", "final-only"):
    r = run(["--kind", "commit", "-"], "again\n", env={"UNSCHMUCKIFY": mode})
    expect(r.returncode == 1, f"UNSCHMUCKIFY={mode} did not check")

# 4. (b) Output is hits only: every FAIL, at most 10 WARN, matches cut to 60 characters, input never echoed.
body = "Retries uploads on HTTP 503, so a brief server error no longer loses a file.\n\n" + "".join(
    f"- step {i} enhances the robust and seamless flow\n" for i in range(8)) + \
    "- [x] All tests pass\n- [x] Tested locally\n"
r = run(["--kind", "pr", "--no-prose", "-"], body)
lines = r.stdout.strip().splitlines()
warn_lines = [l for l in lines if ": WARN " in l]
expect(len(warn_lines) == 10, f"expected 10 WARN lines, got {len(warn_lines)}")
expect(any(re.match(r"\.\.\. \d+ more WARN \(--all to show\)$", l) for l in lines), "no '... N more WARN' line")
expect(sum(bool(re.search(r":\d+: FAIL ", l)) for l in lines) == 2, "not every FAIL was printed")
expect(lines[-1].startswith("check: FAIL"), "last line is not the verdict")
r_all = run(["--kind", "pr", "--no-prose", "--all", "-"], body)
expect(sum(": WARN " in l for l in r_all.stdout.splitlines()) > 10, "--all did not print every WARN")
long = "Fixes " + "x" * 200 + ". Various fixes and improvements " + "y" * 200 + "\n"
r = run(["--kind", "pr", "--no-prose", "-"], long)
for l in r.stdout.splitlines():
    m = re.search(r'"(.*)" ->', l)
    expect(not m or len(m.group(1)) <= 60, f"match longer than 60 characters: {l[:90]}")
expect("x" * 61 not in r.stdout and "y" * 61 not in r.stdout, "input text echoed")

# 5. Exit status, --strict, --list, DIFF_LINES, exemption marker, speed.
expect(run(["--kind", "commit", "-"], "again\n").returncode == 1, "exit was not 1 on a FAIL")
good = open(os.path.join(FIX, "demo_after_pr.md"), encoding="utf-8").read()
expect(run(["--kind", "pr", "-"], good).returncode == 0, "exit was not 0 on a PASS")
expect(run(["--kind", "status", "--strict", "-"], "Started the build.\n").returncode == 1, "--strict did not fail")
lst = run(["--list"]).stdout
expect(all(rid in lst for rid in gen.RULE_IDS) and "40%" in lst, "--list misses rules or thresholds")
r = run(["--kind", "pr", "-"], good, env={"DIFF_LINES": "0"})
expect("length-mismatch" in r.stdout, "DIFF_LINES was not read")
expect(run(["--kind", "commit", "-"], "again <!-- unschmuck-ok: vague-improvements -->\n").returncode == 0,
       "the marker did not exempt")
t = time.time()
run([os.path.join(FIX, "demo_before_pr.md"), "--diff-lines", "3"])
expect(time.time() - t < 1.0, f"check took {time.time() - t:.2f} s")

# 6. The skill's own .md files pass the prose checker (Bad lines, fenced and inline code exempt).
if prose is None:
    failures.append("prose checker not found at ../unschmuckify-writing or ../unschmuckify")
else:
    for root, _, names in os.walk(SKILL):
        if os.sep + "fixtures" in root:
            continue
        for name in names:
            if name.endswith(".md"):
                path = os.path.join(root, name)
                hits, _ = prose.check_text(open(path, encoding="utf-8").read())
                bad = [h for h in hits if h[1] == "FAIL"]
                expect(not bad, f"{os.path.relpath(path, SKILL)} fails the prose checker: "
                       + "; ".join(f"{h[0]} {h[2]} {h[3]!r}" for h in bad))

if failures:
    print("\n".join("FAIL " + f for f in failures))
    print(f"test_check_generated: {len(failures)} failure(s), {len(files)} fixtures ({real} real)")
    sys.exit(1)
print(f"test_check_generated: all passed, {len(files)} fixtures ({real} real), {n} expectations")
