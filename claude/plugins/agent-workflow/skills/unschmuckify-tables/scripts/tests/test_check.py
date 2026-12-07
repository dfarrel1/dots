#!/usr/bin/env python3
"""Tests for scripts/check. Run: python3 scripts/tests/test_check.py  (stdlib only; needs Node.js and Playwright).

Fixtures in fixtures/: bad_<rule-id>[__note].html|md must be flagged with <rule-id>; good_* must have no FAIL.
bad_column-budget__hop-table.html must also show the other faults of the table it reproduces. All fixtures go
through one run of the checker, so the browser starts once.
"""
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
CHECK = os.path.normpath(os.path.join(HERE, "..", "check"))
FIXTURES = os.path.join(HERE, "fixtures")
failures = []


def expect(cond, msg):
    if not cond:
        failures.append(msg)


def run(args, env=None):
    e = dict(os.environ)
    e.pop("UNSCHMUCKIFY", None)
    e.update(env or {})
    return subprocess.run([CHECK] + args, capture_output=True, text=True, env=e, cwd=FIXTURES)


names = sorted(n for n in os.listdir(FIXTURES) if n.startswith(("bad_", "good_")))
expect(len(names) >= 12, f"only {len(names)} fixtures")
res = run(["--all"] + names)
expect(res.returncode == 1, f"all fixtures together: exit {res.returncode}, want 1\n{res.stdout}{res.stderr}")

hits = {}  # fixture -> list of (severity, rule)
for line in res.stdout.splitlines():
    m = re.match(r"^(\S+?)(?::\d+)? table \d+.*?: (FAIL|WARN) ([a-z-]+) ", line)
    if m:
        hits.setdefault(m.group(1), []).append((m.group(2), m.group(3)))
# Collapsed lines ("N more <rule> hits") count too.
for line in res.stdout.splitlines():
    m = re.match(r"^(\S+?) table \d+: \d+ more ([a-z-]+) hits$", line)
    if m:
        hits.setdefault(m.group(1), []).append(("MORE", m.group(2)))

for name in names:
    got = hits.get(name, [])
    if name.startswith("good_"):
        fails = [r for s, r in got if s == "FAIL"]
        expect(not fails, f"{name}: FAIL on a good fixture: {fails}")
    else:
        rule = name[4:].split("__")[0].rsplit(".", 1)[0]
        expect(any(r == rule for _, r in got), f"{name}: expected {rule}, got {got}")

hop = {r for s, r in hits.get("bad_column-budget__hop-table.html", [])}
for rule in ("column-budget", "cell-words", "row-height", "code-break", "back-reference"):
    expect(rule in hop, f"hop table: expected {rule}, got {sorted(hop)}")
expect("connect_certificate broken at" in res.stdout or "goat_zenoh_conne" in res.stdout,
       "hop table: the broken identifiers connect_certificate / goat_zenoh_connect_endpoints are not named")

# Exit status and switches
good = run(["good_table.md"])
expect(good.returncode == 0 and "PASS" in good.stdout, f"good_table.md: exit {good.returncode}\n{good.stdout}")
bad = run(["bad_empty-column.md"])
expect(bad.returncode == 1, f"bad_empty-column.md: exit {bad.returncode}")
off = run(["bad_empty-column.md"], env={"UNSCHMUCKIFY": "off"})
expect(off.returncode == 0 and off.stdout.count("\n") == 1, f"UNSCHMUCKIFY=off: exit {off.returncode}\n{off.stdout}")
lst = run(["--list"])
expect(lst.returncode == 0 and len(lst.stdout.splitlines()) >= 15, "--list prints fewer than 15 rules")
expect(run([]).returncode == 2, "no input should exit 2")

if failures:
    print("\n".join("FAIL: " + f for f in failures))
    sys.exit(1)
print(f"test_check: {len(names)} fixtures, all checks pass")
