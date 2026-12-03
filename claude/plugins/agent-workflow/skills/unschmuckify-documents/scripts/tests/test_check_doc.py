#!/usr/bin/env python3
"""Tests for scripts/check-doc. Run: python3 scripts/tests/test_check_doc.py  (stdlib only, exits 1 on failure).

Fixtures in doc-fixtures/: bad_<rule-id>[__note].md|html must be flagged with <rule-id>; good_*.* must have no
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
CHECK_DOC = os.path.join(SKILL, "scripts", "check-doc")
FIXTURES = os.path.join(HERE, "doc-fixtures")
REF = os.path.join(SKILL, "references", "documents.md")


def find(*candidates):
    return next((p for p in candidates if os.path.exists(p)), None)


PROSE = find(os.path.join(SKILL, "..", "unschmuckify-writing", "scripts", "check"),
             os.path.join(SKILL, "scripts", "check"))

loader = SourceFileLoader("check_doc", CHECK_DOC)
spec = importlib.util.spec_from_loader("check_doc", loader)
cd = importlib.util.module_from_spec(spec)
loader.exec_module(cd)

failures = []


def expect(cond, msg):
    if not cond:
        failures.append(msg)


def hits_of(path=None, text=None, name="x.md"):
    lines, _ = cd.load(path or name, text)
    return cd.check_lines(lines)


def run(args, text=None, env=None):
    e = dict(os.environ)
    e.pop("UNSCHMUCKIFY", None)
    e.update(env or {})
    return subprocess.run([sys.executable, CHECK_DOC] + args, input=text, capture_output=True, text=True, env=e)


# 1. Fixtures
names = sorted(os.listdir(FIXTURES))
expect(len(names) >= 15, f"only {len(names)} fixtures")
for name in names:
    path = os.path.join(FIXTURES, name)
    hits = hits_of(path)
    rules = {h[2] for h in hits}
    fails = {h[2] for h in hits if h[1] == cd.FAIL}
    if name.startswith("bad_"):
        rid = re.match(r"bad_([a-z-]+)", name).group(1)
        expect(rid in cd.RULES, f"{name}: {rid} is not a check-doc rule")
        expect(rid in rules, f"{name}: missed {rid} (got {sorted(rules) or 'nothing'})")
    elif name.startswith("good_"):
        expect(not fails, f"{name}: good fixture FAILED {sorted(fails)}")
    elif name == "demo_before.md":
        expect(len(rules) >= 6, f"demo_before shows only {sorted(rules)}")
    elif name == "demo_after.md":
        expect(not hits, f"demo_after has hits: {hits}")

# 2. Every rule has a catalog entry; every entry is a rule or manual.
ref = open(REF, encoding="utf-8").read()
entries = dict(re.findall(r"^### ([a-z-]+): [^\n]*\*\(([^)]*)\)\*\s*$", ref, re.M))
for rid in cd.RULES:
    expect(rid in entries, f"rule {rid} has no '### {rid}' entry in documents.md")
for rid, sev in entries.items():
    expect(rid in cd.RULES or sev == "manual", f"documents.md entry {rid} is neither a rule nor manual")
expect(len(entries) >= 10, "documents.md has fewer than 10 entries")

# 3. documents.md passes check-doc and the prose checker; fixtures carry no prose FAIL (they are .md files
# inside the skill, which the prose checker's own test reads).
expect(not [h for h in hits_of(REF) if h[1] == cd.FAIL], "documents.md fails check-doc")
if PROSE:
    out = subprocess.run([sys.executable, PROSE, REF], capture_output=True, text=True).stdout
    expect("check: PASS" in out, "documents.md fails the prose checker:\n" + out)
    for name in names:
        out = subprocess.run([sys.executable, PROSE, os.path.join(FIXTURES, name)], capture_output=True,
                             text=True).stdout
        expect("check: PASS" in out, f"{name} fails the prose checker:\n" + out)
else:
    failures.append("prose checker not found")

# 4. Exemptions: Bad: lines and inline code are not counted; the marker exempts its rule only.
expect(not hits_of(text="# T\n\n- Bad: \"## 🚀 Overview **a** **b** **c** **d**\"\n"), "a Bad: line was checked")
expect(not hits_of(text="# T\n\n## Risks `🚀`\n\nText here.\n"), "inline code was checked")
expect(not hits_of(text="# T\n\n## 🚀 Risks <!-- unschmuck-ok: emoji-headings -->\n\nText here.\n"),
       "the line marker did not exempt")
got = {h[2] for h in hits_of(text="# T\n\n# 🚀 Two <!-- unschmuck-ok: header-soup -->\n\nText.\n")}
expect(got == {"emoji-headings"}, f"the marker exempted a rule it did not name: {got}")
frag = "# T\n\n" + "".join(f"- item {i}\n" for i in range(10))
expect("bullet-fragmentation" in {h[2] for h in hits_of(text=frag)}, "fragment list not flagged")
expect(not hits_of(text=frag + "\n<!-- unschmuck-ok: bullet-fragmentation -->\n"), "document marker did not exempt")

# 5. Exit status and --strict.
expect(run(["-"], "# T\n\n## 🚀 Risks\n\nText.\n").returncode == 1, "exit status was not 1 on a FAIL")
expect(run(["-"], "# T\n\nPlain text.\n").returncode == 0, "exit status was not 0 on a PASS")
expect(run(["--strict", "-"], "# T\n\n## Overview\n\nText.\n").returncode == 1, "--strict did not fail on a WARN")
expect(run(["--list"]).stdout.count("\n") == len(cd.RULES), "--list does not print one line per rule")

# 6. (a) UNSCHMUCKIFY=off skips without reading the file.
r = run(["/nonexistent/file.md"], env={"UNSCHMUCKIFY": "off"})
expect(r.returncode == 0 and r.stdout == "check-doc: skipped (UNSCHMUCKIFY=off)\n",
       f"UNSCHMUCKIFY=off did not skip: {r.returncode} {r.stdout!r}")
for mode in ("on", "final-only"):
    expect(run(["-"], "# T\n\n## 🚀 Risks\n\nText.\n", {"UNSCHMUCKIFY": mode}).returncode == 1,
           f"UNSCHMUCKIFY={mode} did not check")

# 7. (b) Output is hits only: every FAIL, at most 10 WARN, matches cut to 60 characters.
long_tail = "zebra-tail-text-that-must-not-appear"
doc = "# T\n\n" + "".join(f"## Overview {i}\n\nText.\n\n" for i in range(15))
doc += "## 🚀 " + "a" * 70 + " " + long_tail + "\n\nText.\n"
out = run(["-"], doc).stdout.splitlines()
warn_lines = [x for x in out if ": WARN " in x]
expect(len(warn_lines) == 10, f"printed {len(warn_lines)} WARN lines, expected 10")
expect(any(x.startswith("... ") and x.endswith(" more WARN (--all to show)") for x in out), "no '... N more WARN'")
expect(any(": FAIL emoji-headings" in x for x in out) and any(": FAIL summary-sandwich" in x for x in out),
       "a FAIL was not printed")
expect(all(long_tail not in x for x in out), "output echoed input text beyond 60 characters")
expect(all(len(m) <= 60 for m in re.findall(r'"([^"]*)" ->', "\n".join(out))), "a match is over 60 characters")
out_all = run(["--all", "-"], doc).stdout
expect(out_all.count(": WARN ") == 15 and "more WARN" not in out_all, "--all did not print every WARN")
expect(all(re.match(r"^(?:-:\d+: (?:FAIL|WARN) |\.\.\. |check-doc: )", x) for x in out),
       "output holds a line that is not a hit or the summary")

# 8. (c) Fast: 2,000 lines in well under a second.
big = "# T\n\n" + "".join(f"## Section {i}\n\nThe **job** runs every {i} minutes and writes one row.\n\n- step {i}\n"
                          for i in range(500))
t = time.time()
r = run(["-"], big)
expect(time.time() - t < 1.0, f"2,000 lines took {time.time() - t:.2f} s")

# 9. HTML is read as HTML.
html = "<html><body><h1>T</h1><h2>\U0001F680 Risks</h2><p>Text.</p><p class='bad'><b>a</b><b>b</b></p></body></html>"
expect({h[2] for h in hits_of(text=html, name="x.html")} == {"emoji-headings"}, "HTML headings not read")

if failures:
    print("\n".join("FAIL " + f for f in failures))
    print(f"test_check_doc: {len(failures)} failure(s), {len(names)} fixtures")
    sys.exit(1)
print(f"test_check_doc: all passed, {len(names)} fixtures")
