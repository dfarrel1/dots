#!/usr/bin/env python3
"""Tests for scripts/check. Run: python3 scripts/tests/test_check.py  (stdlib only, exits 1 on failure)."""
import importlib.util
import os
import re
import subprocess
import sys

sys.dont_write_bytecode = True
from importlib.machinery import SourceFileLoader

HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = os.path.normpath(os.path.join(HERE, "..", ".."))
CHECK = os.path.join(SKILL, "scripts", "check")

loader = SourceFileLoader("check", CHECK)
spec = importlib.util.spec_from_loader("check", loader)
check = importlib.util.module_from_spec(spec)
loader.exec_module(check)

failures = []


def expect(cond, msg):
    if not cond:
        failures.append(msg)


def fails_of(text):
    hits, _ = check.check_text(text)
    return {h[2] for h in hits if h[1] == check.FAIL}, hits


# 1. The corpus: every bad sample is flagged by its expected rule (FAIL or WARN, as the catalog says); every good sample has no FAIL.
n = 0
with open(os.path.join(HERE, "corpus.tsv"), encoding="utf-8") as f:
    for line in f:
        if line.startswith("#") or not line.strip():
            continue
        rule, origin, text = line.rstrip("\n").split("\t", 2)
        n += 1
        got, hits = fails_of(text)
        if rule == "-":
            expect(not got, f"good sample FAILED {sorted(got)}: {text}")
        else:
            rules = {h[2] for h in hits}
            expect(rule in rules, f"bad sample missed {rule} (got {sorted(rules) or 'nothing'}): {text}")
expect(n >= 60, f"corpus has only {n} samples")

# 2. Every rule the checker reports has a catalog entry, and every catalog entry is a rule or marked manual.
catalog = open(os.path.join(SKILL, "references", "catalog.md"), encoding="utf-8").read()
entries = dict(re.findall(r"^### ([a-z-]+):?[^\n]*?\*\(([^)]*)\)\*", catalog, re.M))
for rid in check.rule_ids():
    expect(rid in entries, f"rule {rid} has no '### {rid}' entry in catalog.md")
for rid, sev in entries.items():
    expect(rid in check.rule_ids() or sev == "manual", f"catalog entry {rid} is neither a rule nor manual")

# 3. Exemptions: examples and quotations are not checked; the marker exempts only the named rule.
expect(not fails_of("- Bad: \"Great question!\"\n")[0], "a Bad: line was checked")
expect(not fails_of("> You're absolutely right.\n")[0], "a > quotation line was checked")
expect(not fails_of("```\nhope this helps\n```\n")[0], "a code fence was checked")
expect(not fails_of("Great question! <!-- unschmuck-ok: sycophancy -->\n")[0], "the marker did not exempt")
expect("closing-offer" in fails_of("Great question, hope this helps <!-- unschmuck-ok: sycophancy -->\n")[0],
       "the marker exempted a rule it did not name")
html = ('<p>The limit is 100.</p><p class="bad">Great question!</p><blockquote>Honestly, wow.</blockquote>'
        '<code>let me know if you</code><p>Hope this helps!</p>')
hits, _ = check.check_text(html, is_html=True)
expect({h[2] for h in hits if h[1] == check.FAIL} == {"closing-offer"}, f"HTML exemptions wrong: {hits}")

# 4. Exit status: 1 on FAIL, 0 on PASS, and --strict fails on warnings.
def run(args, text):
    return subprocess.run([sys.executable, CHECK] + args + ["-"], input=text, capture_output=True, text=True)

expect(run([], "Great question!\n").returncode == 1, "exit status was not 1 on a FAIL")
expect(run([], "The limit is 100.\n").returncode == 0, "exit status was not 0 on a PASS")
expect(run(["--strict"], "There are three tests.\n").returncode == 1, "--strict did not fail on a WARN")

# 4b. Short-circuit and output cap.
r = subprocess.run([sys.executable, CHECK, "-"], input="Great question!\n", capture_output=True, text=True,
                   env={**os.environ, "UNSCHMUCKIFY": "off"})
expect(r.returncode == 0 and r.stdout.strip() == "check: skipped (UNSCHMUCKIFY=off)", "UNSCHMUCKIFY=off did not skip")
many = "\n\n".join(f"There are {i} tests." for i in range(15)) + "\n"
out = run([], many).stdout
expect(out.count(": WARN ") == 10 and "5 more WARN" in out, "WARN output was not capped at 10")
expect(run(["--all"], many).stdout.count(": WARN ") == 15, "--all did not show every WARN")

# 5. The skill's own files pass.
for root, _, files in os.walk(SKILL):
    for name in files:
        if name.endswith(".md"):
            path = os.path.join(root, name)
            got, hits = fails_of(open(path, encoding="utf-8").read())
            expect(not got, f"{os.path.relpath(path, SKILL)} fails its own checker: "
                   + "; ".join(f"{h[0]} {h[2]} {h[3]!r}" for h in hits if h[1] == check.FAIL))

if failures:
    print("\n".join("FAIL " + f for f in failures))
    print(f"test_check: {len(failures)} failure(s), {n} corpus samples")
    sys.exit(1)
print(f"test_check: all passed, {n} corpus samples")
