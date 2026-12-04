#!/usr/bin/env python3
"""Tests for scripts/check-design. Run: python3 scripts/tests/test_check_design.py  (stdlib only, exits 1 on failure).

Fixtures in design-fixtures/: bad_<rule-id>[__note].md must be flagged with <rule-id>; good_*.md must have no
FAIL; demo_before.md must show 6 or more rules; demo_after.md must have no hit.
"""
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
CHECK_DESIGN = os.path.join(SKILL, "scripts", "check-design")
FIXTURES = os.path.join(HERE, "design-fixtures")
REF = os.path.join(SKILL, "references", "design.md")


def find(*candidates):
    return next((p for p in candidates if os.path.exists(p)), None)


PROSE = find(os.path.join(SKILL, "..", "unschmuckify-writing", "scripts", "check"),
             os.path.join(SKILL, "scripts", "check"))
CHECK_DOC = find(os.path.join(SKILL, "..", "unschmuckify-documents", "scripts", "check-doc"),
                 os.path.join(SKILL, "scripts", "check-doc"))

os.environ.pop("UNSCHMUCKIFY", None)
loader = SourceFileLoader("check_design", CHECK_DESIGN)
spec = importlib.util.spec_from_loader("check_design", loader)
cg = importlib.util.module_from_spec(spec)
loader.exec_module(cg)

failures = []

# The realistic LLM design doc must also show these rules.
EXTRA = {"bad_options-without-recommendation__llm.md": {"buzzword-architecture", "microservice-per-noun",
                                                         "future-proof-goal", "decision-surfacing"}}


def expect(cond, msg):
    if not cond:
        failures.append(msg)


def hits_of(path=None, text=None, name="x.md"):
    lines, _ = cg.cd.load(path or name, text)
    return cg.check_design(lines)


def run(args, text=None, env=None):
    e = dict(os.environ)
    e.pop("UNSCHMUCKIFY", None)
    e.update(env or {})
    return subprocess.run([sys.executable, CHECK_DESIGN] + args, input=text, capture_output=True, text=True, env=e)


# 1. Fixtures
names = sorted(os.listdir(FIXTURES))
expect(len(names) >= 10, f"only {len(names)} fixtures")
for name in names:
    path = os.path.join(FIXTURES, name)
    hits = hits_of(path)
    rules = {h[2] for h in hits}
    fails = {h[2] for h in hits if h[1] == cg.FAIL}
    if name.startswith("bad_"):
        rid = re.match(r"bad_([a-z-]+)", name).group(1)
        expect(rid in cg.RULES, f"{name}: {rid} is not a check-design rule")
        expect(rid in rules, f"{name}: missed {rid} (got {sorted(rules) or 'nothing'})")
        expect(EXTRA.get(name, set()) <= rules, f"{name}: missed {sorted(EXTRA.get(name, set()) - rules)}")
    elif name.startswith("good_"):
        expect(not fails, f"{name}: good fixture FAILED {sorted(fails)}")
    elif name == "demo_before.md":
        expect(len(rules) >= 6, f"demo_before shows only {sorted(rules)}")
    elif name == "demo_after.md":
        expect(not hits, f"demo_after has hits: {hits}")

# 2. Every rule has a catalog entry; every entry is a rule or manual.
ref = open(REF, encoding="utf-8").read()
entries = dict(re.findall(r"^### ([a-z-]+): [^\n]*\*\(([^)]*)\)\*\s*$", ref, re.M))
for rid in cg.RULES:
    expect(rid in entries, f"rule {rid} has no '### {rid}' entry in design.md")
for rid, sev in entries.items():
    expect(rid in cg.RULES or sev == "manual", f"design.md entry {rid} is neither a rule nor manual")
expect(10 <= len(entries) <= 20, f"design.md has {len(entries)} entries, expected 10 to 20")

# 3. design.md passes check-design, check-doc and the prose checker; fixtures carry no prose FAIL.
expect(not [h for h in hits_of(REF) if h[1] == cg.FAIL], "design.md fails check-design")
for tool, label in ((CHECK_DOC, "check-doc"), (PROSE, "check")):
    if not tool:
        failures.append(f"{label} not found")
        continue
    out = subprocess.run([sys.executable, tool, REF], capture_output=True, text=True).stdout
    expect(f"{label}: PASS" in out, f"design.md fails {label}:\n" + out)
if PROSE:
    for name in names:
        out = subprocess.run([sys.executable, PROSE, os.path.join(FIXTURES, name)], capture_output=True,
                             text=True).stdout
        expect("check: PASS" in out, f"{name} fails the prose checker:\n" + out)

# 4. Exemptions.
opts = "# T\n\nLoad is 5 req/s.\n\n## Options\n\nA or B.\n"
expect("options-without-recommendation" in {h[2] for h in hits_of(text=opts)}, "options section not flagged")
expect(not hits_of(text=opts.replace("## Options", "## Options <!-- unschmuck-ok: options-without-recommendation -->")),
       "the line marker did not exempt")
expect(not hits_of(text=opts + "\n## Decision\n\nWe will use A because it is cheaper.\n"),
       "a decision right after the options was not seen")
buzz = "# T\n\nKafka, Kubernetes, CQRS and a service mesh.\n"
expect("buzzword-architecture" in {h[2] for h in hits_of(text=buzz)}, "buzzwords not flagged")
expect("buzzword-architecture" not in {h[2] for h in hits_of(text=buzz + "\nPeak load is 40,000 req/s.\n")},
       "buzzwords flagged despite load numbers")
expect("buzzword-architecture" not in
       {h[2] for h in hits_of(text=buzz + "\n<!-- unschmuck-ok: buzzword-architecture -->\n")},
       "document marker did not exempt")

# 5. Exit status, --strict, --list.
expect(run(["-"], opts).returncode == 1, "exit status was not 1 on a FAIL")
expect(run(["-"], "# T\n\nLoad is 5 req/s.\n").returncode == 0, "exit status was not 0 on a PASS")
expect(run(["--strict", "-"], "# T\n\nNo numbers here.\n").returncode == 1, "--strict did not fail on a WARN")
expect(run(["--list"]).stdout.count("\n") == len(cg.RULES), "--list does not print one line per rule")

# 6. (a) UNSCHMUCKIFY=off skips without reading the file.
r = run(["/nonexistent/file.md"], env={"UNSCHMUCKIFY": "off"})
expect(r.returncode == 0 and r.stdout == "check-design: skipped (UNSCHMUCKIFY=off)\n",
       f"UNSCHMUCKIFY=off did not skip: {r.returncode} {r.stdout!r}")
expect(run(["-"], opts, {"UNSCHMUCKIFY": "final-only"}).returncode == 1, "UNSCHMUCKIFY=final-only did not check")

# 7. (b) Output is hits only: every FAIL, at most 10 WARN, matches cut to 60 characters.
tail = "zebra-tail-text-that-must-not-appear"
doc = "# T\n\n## Goals\n\n" + "".join(f"- The system must be flexible, case {i}.\n" for i in range(14))
doc += "\n## Options\n\nA or B.\n\n## Plan\n\nWe rewrite the " + "x" * 60 + " platform from scratch " + tail + "\n"
out = run(["-"], doc).stdout.splitlines()
expect(len([x for x in out if ": WARN " in x]) == 10, "did not cap WARN lines at 10")
expect(any(x.endswith(" more WARN (--all to show)") for x in out), "no '... N more WARN'")
expect(any(": FAIL options-without-recommendation" in x for x in out), "a FAIL was not printed")
expect(all(tail not in x for x in out), "output echoed input text beyond 60 characters")
expect(all(len(m) <= 60 for m in re.findall(r'"([^"]*)" ->', "\n".join(out))), "a match is over 60 characters")
out_all = run(["--all", "-"], doc).stdout
expect("more WARN" not in out_all and out_all.count(": WARN ") > 10, "--all did not print every WARN")

# 8. (c) Fast: 2,000 lines in well under a second.
big = "# T\n\n" + "".join(f"## Part {i}\n\nThe OrderService handles {i} req/s with Kafka.\n\n- step {i}\n"
                          for i in range(500))
t = time.time()
run(["-"], big)
expect(time.time() - t < 1.0, f"2,000 lines took {time.time() - t:.2f} s")

# 9. Engineering rules: severities, and what satisfies them.
for rid, sev in (("no-failure-modes", "FAIL"), ("config-sprawl", "WARN"), ("retry-without-budget", "WARN"),
                 ("check-theater", "WARN")):
    expect(cg.RULES[rid][0] == sev and sev in entries.get(rid, "").upper(), f"{rid} is not {sev} in check-design and design.md")
three = "# T\n\nLoad is 5 req/s.\n\n## A\n\nOne.\n\n## B\n\nWe will use B.\n\n## C\n\nThree.\n"
expect("no-failure-modes" in {h[2] for h in hits_of(text=three)}, "a 3-section design with no failure section passed")
expect("no-failure-modes" not in {h[2] for h in hits_of(text=three + "\n## Risks and rollback\n\nRedeploy the old image.\n")},
       "a Risks and rollback section was not seen")
expect("no-failure-modes" not in {h[2] for h in hits_of(text="# T\n\nLoad is 5 req/s.\n")}, "a one-paragraph note was held to it")
r1 = "# T\n\nLoad is 5 req/s.\n\nThe client retries on error.\n"
expect("retry-without-budget" in {h[2] for h in hits_of(text=r1)}, "an unbounded retry was not flagged")
expect("retry-without-budget" not in {h[2] for h in hits_of(text=r1.replace("on error", "up to 3 times with backoff"))},
       "a bounded retry was flagged")
h1 = "# T\n\nLoad is 5 req/s.\n\nThe `/health` endpoint returns 200.\n"
expect("check-theater" in {h[2] for h in hits_of(text=h1)}, "an always-200 health check was not flagged")
expect("check-theater" not in {h[2] for h in hits_of(text=h1.replace("returns 200", "runs SELECT 1 and returns 200"))},
       "a health check that queries the database was flagged")

if failures:
    print("\n".join("FAIL " + f for f in failures))
    print(f"test_check_design: {len(failures)} failure(s), {len(names)} fixtures")
    sys.exit(1)
print(f"test_check_design: all passed, {len(names)} fixtures")
