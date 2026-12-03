#!/usr/bin/env python3
"""Tests for scripts/check-page. Run: python3 scripts/tests/test_check_page.py  (stdlib only, exits 1 on failure)."""
import importlib.util
import os
import re
import subprocess
import sys
import time

sys.dont_write_bytecode = True
from importlib.machinery import SourceFileLoader

HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = os.path.normpath(os.path.join(HERE, "..", ".."))
CHECK_PAGE = os.path.join(SKILL, "scripts", "check-page")
FIX = os.path.join(HERE, "page-fixtures")

loader = SourceFileLoader("check_page", CHECK_PAGE)
spec = importlib.util.spec_from_loader("check_page", loader)
cp = importlib.util.module_from_spec(spec)
loader.exec_module(cp)

failures = []


def expect(cond, msg):
    if not cond:
        failures.append(msg)


def run(args, env_extra=None):
    env = dict(os.environ)
    env.pop("UNSCHMUCKIFY", None)
    env.update(env_extra or {})
    return subprocess.run([sys.executable, CHECK_PAGE] + args, capture_output=True, text=True, env=env)


def hits_of(name):
    path = os.path.join(FIX, name)
    return cp.check(open(path, encoding="utf-8").read(), name.endswith(".svg"))


# 1. Bad fixtures are flagged with their expected rule (at the expected severity); good fixtures have no FAIL.
BAD = {
    "bad_gradient_soup.html": ("gradient-soup", "WARN"),
    "bad_gradient_text.html": ("gradient-soup", "FAIL"),
    "bad_emoji_heading.html": ("emoji-icons", "FAIL"),
    "bad_emoji_list.html": ("emoji-icons", "WARN"),
    "bad_card_nested.html": ("card-soup", "FAIL"),
    "bad_card_many.html": ("card-soup", "WARN"),
    "bad_spacing.html": ("inconsistent-spacing", "FAIL"),
    "bad_type_sizes.html": ("too-many-type-sizes", "WARN"),
    "bad_colors.html": ("too-many-colors", "WARN"),
    "bad_tiny_text.html": ("tiny-text", "FAIL"),
    "bad_shadow.html": ("heavy-shadow", "WARN"),
    "bad_placeholder.html": ("placeholder-copy", "FAIL"),
    "bad_fake_kpi.html": ("fake-dashboard", "WARN"),
    "bad_svg_tiny.svg": ("svg-tiny-text", "WARN"),
    "bad_svg_overlap.svg": ("label-collision", "WARN"),
    "bad_svg_effects.svg": ("diagram-effects", "WARN"),
    "bad_svg_rainbow.svg": ("rainbow-palette", "WARN"),
    "bad_svg_arrows.svg": ("unlabeled-arrow", "WARN"),
}
for name, (rid, sev) in BAD.items():
    got = {(h[2], h[1]) for h in hits_of(name)}
    expect((rid, sev) in got, f"{name}: expected {sev} {rid}, got {sorted(got) or 'nothing'}")

# The realistic pages: every habit they were written to show is caught.
for name, rules in {
    "bad_llm_landing.html": {"gradient-soup", "emoji-icons", "fake-dashboard", "placeholder-copy",
                             "tiny-text", "heavy-shadow", "inconsistent-spacing", "too-many-colors",
                             "too-many-type-sizes"},
    "demo_before.html": {"emoji-icons", "card-soup", "fake-dashboard", "inconsistent-spacing", "tiny-text",
                         "too-many-colors", "too-many-type-sizes"},
}.items():
    got = {h[2] for h in hits_of(name)}
    expect(rules <= got, f"{name}: missed {sorted(rules - got)}")

GOOD = ["good_clean.html", "good_kpi_with_baseline.html", "good_figure.svg", "good_exempt.html", "demo_after.html"]
for name in GOOD:
    fails = [h for h in hits_of(name) if h[1] == "FAIL"]
    expect(not fails, f"{name}: good fixture FAILED {fails}")
for name in ("good_clean.html", "demo_after.html", "good_figure.svg"):
    expect(not hits_of(name), f"{name}: clean fixture has hits {hits_of(name)}")
n_fixtures = len([f for f in os.listdir(FIX) if f.endswith((".html", ".svg"))])
expect(n_fixtures >= 15, f"only {n_fixtures} fixtures")

# 2. Exemptions: comment before an element, class on the element, same-line comment, and only the named rule.
html = '<h2>🚀 Go</h2>\n<!-- unschmuck-ok: emoji-icons -->\n<h2>🚀 Shown as an example</h2>\n'
expect(len([h for h in cp.check(html, False) if h[2] == "emoji-icons"]) == 1, "comment marker did not exempt")
html = '<!-- unschmuck-ok: card-soup -->\n<h2>🚀 Go</h2>\n'
expect(any(h[2] == "emoji-icons" for h in cp.check(html, False)), "marker exempted a rule it did not name")

# 3. Every rule check-page prints has a "### <id>" entry in ui.md or illustrations.md.
docs = ""
for f in ("ui.md", "illustrations.md"):
    docs += open(os.path.join(SKILL, "references", f), encoding="utf-8").read()
entries = set(re.findall(r"^### ([a-z0-9-]+):", docs, re.M))
listed = [line.split("\t")[0] for line in run(["--list"]).stdout.splitlines() if line.strip()]
expect(len(listed) == len(cp.RULES), f"--list printed {len(listed)} rules, RULES has {len(cp.RULES)}")
for rid in listed:
    expect(rid in entries, f"rule {rid} has no '### {rid}' entry in ui.md or illustrations.md")
for f in ("ui.md", "illustrations.md"):
    text = open(os.path.join(SKILL, "references", f), encoding="utf-8").read()
    n = len(re.findall(r"^### [a-z0-9-]+: .+ \*\((?:FAIL|WARN|manual)[^)]*\)\*$", text, re.M))
    expect(n >= 10, f"{f} has only {n} entries in the heading format")
    expect("## Sources" in text, f"{f} has no Sources section")


# 4. Both reference files pass the prose checker (found next door first, then in this skill).
def prose_checker():
    for cand in (os.path.join(SKILL, "..", "unschmuckify-writing", "scripts", "check"),
                 os.path.join(SKILL, "scripts", "check")):
        if os.path.isfile(cand):
            return os.path.normpath(cand)
    return None


prose = prose_checker()
expect(prose is not None, "prose checker not found")
expect(cp.find_prose_checker() == prose, "check-page resolves a different prose checker than the test")
if prose:
    for f in ("ui.md", "illustrations.md"):
        r = subprocess.run([sys.executable, prose, os.path.join(SKILL, "references", f)], capture_output=True, text=True,
                           env={k: v for k, v in os.environ.items() if k != "UNSCHMUCKIFY"})
        expect(re.search(r"^check: PASS ", r.stdout, re.M) is not None, f"{f} does not pass the prose checker:\n{r.stdout}")

# 5. Output format and exit status.
r = run([os.path.join(FIX, "bad_emoji_heading.html")])
expect(r.returncode == 1, "exit status was not 1 on a FAIL")
expect(re.search(r'^\S+:\d+: FAIL emoji-icons ".*" -> ', r.stdout, re.M), f"hit line format wrong:\n{r.stdout}")
expect(re.search(r"^check-page: FAIL \S+: \d+ fail, \d+ warn$", r.stdout, re.M), "summary line format wrong")
expect(run([os.path.join(FIX, "good_clean.html")]).returncode == 0, "exit status was not 0 on a PASS")
expect(run(["--strict", os.path.join(FIX, "bad_fake_kpi.html")]).returncode == 1, "--strict did not fail on a WARN")
expect(run([os.path.join(FIX, "bad_fake_kpi.html")]).returncode == 0, "a WARN alone failed without --strict")
expect(run(["notes.txt"]).returncode == 2, "a non-HTML file was not a usage error")

# 6. UNSCHMUCKIFY=off skips without reading any file; other values run the check.
r = run(["/nonexistent/page.html"], {"UNSCHMUCKIFY": "off"})
expect(r.returncode == 0 and r.stdout.strip() == "check-page: skipped (UNSCHMUCKIFY=off)",
       f"UNSCHMUCKIFY=off did not skip: {r.returncode} {r.stdout!r}")
for v in ("final-only", "on"):
    r = run([os.path.join(FIX, "bad_emoji_heading.html")], {"UNSCHMUCKIFY": v})
    expect(r.returncode == 1, f"UNSCHMUCKIFY={v} did not run the check")

# 7. Hits only: every FAIL, at most 10 WARN lines then a count, --all shows the rest, matches cut to 60 chars.
items = "\n".join(f"<li>✅ item {i}</li>" for i in range(15))
page = os.path.join(HERE, "_tmp_many_warn.html")
with open(page, "w", encoding="utf-8") as f:
    f.write("<h2>🚀 Title</h2><h3>🔥 Two</h3>\n<ul>\n" + items + "\n</ul>\n<p>" + "word " * 200 + "</p>\n")
try:
    out = run([page]).stdout.splitlines()
    warn_lines = [l for l in out if re.match(r"\S+:\d+: WARN ", l)]
    fail_lines = [l for l in out if re.match(r"\S+:\d+: FAIL ", l)]
    expect(len(fail_lines) == 2, f"not every FAIL printed: {len(fail_lines)}")
    expect(len(warn_lines) == 10, f"{len(warn_lines)} WARN lines printed, want 10")
    expect("... 5 more WARN (--all to show)" in out, f"no overflow line: {out[-2:]}")
    expect(any(l.endswith("2 fail, 15 warn") for l in out), "summary does not count the hidden warnings")
    out_all = run(["--all", page]).stdout.splitlines()
    expect(len([l for l in out_all if re.match(r"\S+:\d+: WARN ", l)]) == 15, "--all did not print every WARN")
    expect("word word" not in "\n".join(out_all), "output echoed input text beyond the match")
    for l in out_all:
        m = re.search(r'(?:WARN|FAIL) [a-z-]+ "(.*)" -> ', l)
        if m:
            expect(len(m.group(1)) <= 60, f"match longer than 60 characters: {m.group(1)!r}")
finally:
    os.remove(page)

# 8. No network, and fast: a 2,000-line page checks in well under a second.
big = "<!doctype html><html><head><style>\n" + "\n".join(
    f".c{i}{{margin:{i % 7 * 4}px;color:#{i % 9}{i % 9}{i % 9}}}" for i in range(400)) + "\n</style></head><body>\n"
big += "\n".join(f"<div class=\"row\"><p>Row {i}: 412 builds, +3% vs last week</p></div>" for i in range(1600))
big += "\n</body></html>\n"
t0 = time.time()
cp.check(big, False)
elapsed = time.time() - t0
expect(big.count("\n") >= 2000 and elapsed < 1.0, f"2,000-line page took {elapsed:.2f}s")
src = open(CHECK_PAGE, encoding="utf-8").read()
expect(not re.search(r"^\s*(?:import|from)\s+(?:urllib|http\.client|socket|requests)", src, re.M),
       "check-page imports a network module")

if failures:
    print("\n".join("FAIL " + f for f in failures))
    print(f"test_check_page: {len(failures)} failure(s), {n_fixtures} fixtures")
    sys.exit(1)
print(f"test_check_page: all passed, {n_fixtures} fixtures, {len(cp.RULES)} rules, 2,000-line page in {elapsed:.2f}s")
