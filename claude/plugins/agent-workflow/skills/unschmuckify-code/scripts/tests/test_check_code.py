#!/usr/bin/env python3
"""Tests for scripts/check-code. Run: python3 scripts/tests/test_check_code.py  (stdlib only, exits 1 on failure).

Fixtures live in code-fixtures/. A file named  bad__<rule-id>__<name>.<ext>  must be flagged with that rule (FAIL or
WARN, as references/code.md says); a file named  good__<name>.<ext>  must have no FAIL. Names containing
".transcript." are code Claude wrote in real sessions, with names removed.
"""
import importlib.util
import os
import re
import subprocess
import sys
import tempfile
import time

sys.dont_write_bytecode = True
from importlib.machinery import SourceFileLoader

HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = os.path.normpath(os.path.join(HERE, "..", ".."))
CHECK_CODE = os.path.join(SKILL, "scripts", "check-code")
FIXTURES = os.path.join(HERE, "code-fixtures")
CODE_MD = os.path.join(SKILL, "references", "code.md")

loader = SourceFileLoader("check_code", CHECK_CODE)
spec = importlib.util.spec_from_loader("check_code", loader)
cc = importlib.util.module_from_spec(spec)
loader.exec_module(cc)

failures = []


def expect(cond, msg):
    if not cond:
        failures.append(msg)


def hits_of(path):
    return cc.check_files([(path, path)]).get(path, [])


def run(args, env=None):
    e = dict(os.environ)
    e.pop("UNSCHMUCKIFY", None)
    e.update(env or {})
    return subprocess.run([sys.executable, CHECK_CODE] + args, capture_output=True, text=True, env=e)


# 1. Fixtures: every bad file is flagged by its rule; every good file has no FAIL.
names = sorted(os.listdir(FIXTURES))
bad = [n for n in names if n.startswith("bad__")]
good = [n for n in names if n.startswith("good__")]
for n in bad:
    rule = n.split("__")[1]
    expect(rule in cc.rule_ids(), f"{n}: fixture names unknown rule {rule}")
    got = {h[2] for h in hits_of(os.path.join(FIXTURES, n))}
    expect(rule in got, f"{n}: missed {rule} (got {sorted(got) or 'nothing'})")
for n in good:
    fails = [h for h in hits_of(os.path.join(FIXTURES, n)) if h[1] == cc.FAIL]
    expect(not fails, f"{n}: good fixture FAILED: " + "; ".join(f"{h[0]} {h[2]} {h[3]!r}" for h in fails))
langs = {os.path.splitext(n)[1] for n in bad + good}
expect(len(bad) + len(good) >= 25, f"only {len(bad) + len(good)} fixtures")
expect({".py", ".go", ".sh"} <= langs and langs & {".js", ".ts"}, f"fixture languages missing: {sorted(langs)}")
expect(sum(".transcript." in n for n in names) >= 5, "fewer than 5 transcript fixtures")

# 2. The demo pair: the before file shows five or more habits; the after file is clean.
before = {h[2] for h in hits_of(os.path.join(FIXTURES, "demo_before.py"))}
after = hits_of(os.path.join(FIXTURES, "demo_after.py"))
expect(len(before) >= 5, f"demo_before.py shows only {sorted(before)}")
expect(not after, f"demo_after.py has hits: {after}")

# 3. Every rule check-code prints has a catalog entry; every catalog entry is a rule or manual.
md = open(CODE_MD, encoding="utf-8").read()
entries = dict(re.findall(r"^### ([a-z-]+): [^\n]*?\*\(([^)]*)\)\*", md, re.M))
for rid in cc.rule_ids():
    expect(rid in entries, f"rule {rid} has no '### {rid}:' entry in code.md")
for rid, sev in entries.items():
    expect(rid in cc.rule_ids() or sev == "manual", f"code.md entry {rid} is neither a rule nor manual")
for rid in ("session-comment", "narrating-comment", "session-vocabulary", "clever-name", "defensive-impossible",
            "needless-abstraction", "placeholder", "hollow-test", "silenced-test", "filler-docstring", "scope-creep",
            "decorated-log", "vague-error", "dead-flag", "vcs-comment"):  # the entries of the first code.md
    expect(rid in entries, f"code.md lost the entry {rid}")
listed = {line.split("\t")[0] for line in run(["--list"]).stdout.splitlines()}
expect(listed == set(cc.rule_ids()), f"--list prints {sorted(listed)}")

# 4. code.md passes the prose checker.
prose = cc.find_prose_checker()
expect(prose is not None, "no prose checker found (../unschmuckify-writing/scripts/check or scripts/check)")
if prose:
    r = subprocess.run([sys.executable, prose, CODE_MD], capture_output=True, text=True)
    expect(r.returncode == 0 and "PASS" in r.stdout.splitlines()[-1],
           "code.md fails the prose checker:\n" + "\n".join(l for l in r.stdout.splitlines() if " FAIL " in l))

# 5. Exemption marker, skipped directories, exit status.
with tempfile.TemporaryDirectory() as d:
    p = os.path.join(d, "m.py")
    open(p, "w").write("def f(g):\n    try:\n        g()\n    except Exception:  # unschmuck-ok: swallowed-error\n"
                       "        pass\n")
    expect(not hits_of(p), "the marker did not exempt swallowed-error")
    open(p, "w").write("def f(g):\n    try:\n        g()\n    except Exception:  # unschmuck-ok: dead-flag\n"
                       "        pass\n")
    expect("swallowed-error" in {h[2] for h in hits_of(p)}, "the marker exempted a rule it did not name")
    os.makedirs(os.path.join(d, "node_modules"))
    open(os.path.join(d, "node_modules", "x.js"), "w").write("try { a() } catch (e) {}\n")
    open(os.path.join(d, "gen.go"), "w").write("// Code generated by protoc. DO NOT EDIT.\nfunc f() { _ = err }\n")
    os.remove(p)
    r = run([d])
    expect(r.returncode == 0 and "0 fail, 0 warn" in r.stdout, f"vendored or generated files were checked: {r.stdout}")
expect(run([os.path.join(FIXTURES, "good__wrap-error.go")]).returncode == 0, "exit status was not 0 on a PASS")
expect(run([os.path.join(FIXTURES, "bad__swallowed-error__discard.go")]).returncode == 1, "exit status was not 1 on FAIL")
expect(run(["--strict", os.path.join(FIXTURES, "bad__print-debug__parser.py")]).returncode == 1,
       "--strict did not fail on a WARN")
expect(run([os.path.join(FIXTURES, "no-such-file.py")]).returncode == 2, "exit status was not 2 on a missing path")

# 6. UNSCHMUCKIFY=off skips without reading anything; on and final-only run the check.
r = run([os.path.join(FIXTURES, "no-such-file.py")], {"UNSCHMUCKIFY": "off"})
expect(r.returncode == 0 and r.stdout.strip() == "check-code: skipped (UNSCHMUCKIFY=off)",
       f"UNSCHMUCKIFY=off did not skip: {r.returncode} {r.stdout!r}")
for v in ("on", "final-only"):
    r = run([os.path.join(FIXTURES, "bad__swallowed-error__discard.go")], {"UNSCHMUCKIFY": v})
    expect(r.returncode == 1, f"UNSCHMUCKIFY={v} did not run the check")

# 7. Output is hits only: every FAIL, at most 10 WARN lines and a count, matches cut to 60 characters, and fast.
with tempfile.TemporaryDirectory() as d:
    p = os.path.join(d, "many.py")
    long_name = "x" * 80
    body = "".join(f"def f{i}(a=None, b=None, c=None, d=None, e=None):\n    print('{long_name}')\n" for i in range(12))
    body += "def g(h):\n    try:\n        h()\n    except Exception:\n        pass\n"
    body += "def k(h):\n    try:\n        h()\n    except:\n        pass\n"
    body += "\n".join(f"VALUE_{i} = {i}" for i in range(2000 - body.count("\n"))) + "\n"
    open(p, "w").write(body)
    t0 = time.time()
    r = run([p])
    elapsed = time.time() - t0
    out = r.stdout.splitlines()
    warns = [l for l in out if l.startswith(p) and " WARN " in l]
    fails = [l for l in out if l.startswith(p) and " FAIL " in l]
    expect(len(fails) == 2, f"not every FAIL was printed: {fails}")
    expect(len(warns) == 10, f"{len(warns)} WARN lines printed, expected 10")
    expect(any(re.fullmatch(r"\.\.\. 14 more WARN \(--all to show\)", l) for l in out), f"no WARN count line: {out[-3:]}")
    expect(all(len(m) <= 60 for m in re.findall(r'"(.*)" ->', r.stdout)), "a match was longer than 60 characters")
    expect(long_name not in r.stdout, "input text beyond the match was echoed")
    expect(all(l.startswith((p, "...", "check-code:")) for l in out), "output has lines that are not hits")
    expect(len([l for l in run(["--all", p]).stdout.splitlines() if l.startswith(p) and " WARN " in l]) == 24, "--all did not show all")
    expect(elapsed < 1.0, f"2,000 lines took {elapsed:.2f} s")

if failures:
    print("\n".join("FAIL " + f for f in failures))
    print(f"test_check_code: {len(failures)} failure(s), {len(bad) + len(good)} fixtures")
    sys.exit(1)
print(f"test_check_code: all passed, {len(bad)} bad and {len(good)} good fixtures plus the demo pair")
