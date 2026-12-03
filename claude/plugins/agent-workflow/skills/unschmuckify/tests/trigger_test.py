#!/usr/bin/env python3
"""Trigger test for the unschmuckify skills: does each subskill fire on its own domain's tasks and not on others'?

It gives a model only the seven skills' names and descriptions (read from each SKILL.md) and the tasks in
tasks.tsv, and asks which skills each task should load, as Claude Code decides from descriptions alone.

Pass: for every task the expected subskill is chosen and no other subskill is, except those the task lists after
"+" (a design doc may also load documents and writing, as the router says); the router `unschmuckify` may be
chosen alongside any subskill. A task marked "none" must load no unschmuckify skill at all.

Usage: python3 trigger_test.py [--model sonnet] [--runs 1]
Needs the `claude` CLI on PATH. Exit 1 on any miss. Writes the last run's choices to trigger-results.txt.
"""
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SKILLS = os.path.normpath(os.path.join(HERE, "..", ".."))
NAMES = ["unschmuckify", "unschmuckify-writing", "unschmuckify-documents", "unschmuckify-ui",
         "unschmuckify-code", "unschmuckify-systems", "unschmuckify-generated"]


def description(name):
    text = open(os.path.join(SKILLS, name, "SKILL.md"), encoding="utf-8").read()
    m = re.search(r"^description:\s*(.*)$", text, re.M)
    d = m.group(1).strip()
    return d[1:-1].replace('\\"', '"') if d.startswith('"') else d


def tasks():
    out = []
    for line in open(os.path.join(HERE, "tasks.tsv"), encoding="utf-8"):
        if line.strip() and not line.startswith("#"):
            exp, task = line.rstrip("\n").split("\t", 1)
            out.append((exp, task))
    return out


def ask(model, ts, retry=2):
    skills = "\n".join(f"- {n}: {description(n)}" for n in NAMES)
    listing = "\n".join(f"{i}. {t}" for i, (_, t) in enumerate(ts, 1))
    prompt = (
        "You are Claude Code deciding which skills to load. A skill is loaded only when its description says it "
        "applies to the task. Other skills also exist for running tests, searching and editing; those are not "
        "listed, so a task may load none of these.\n\nSkills:\n" + skills + "\n\nTasks:\n" + listing +
        "\n\nFor each task, list the names of every listed skill you would load. Reply with JSON only: "
        '{"1": ["name", ...], "2": [], ...}')
    r = subprocess.run(["claude", "-p", "--model", model, prompt], capture_output=True, text=True, timeout=600)
    m = re.search(r"\{.*\}", r.stdout, re.S)
    if not m:
        sys.exit(f"trigger_test: no JSON in model output:\n{r.stdout}\n{r.stderr}")
    got = {int(k): v for k, v in json.loads(m.group(0)).items()}
    missing = [i for i in range(1, len(ts) + 1) if i not in got]
    if missing and retry:
        return ask(model, ts, retry - 1)
    if missing:
        sys.exit(f"trigger_test: the model's answer left out tasks {missing}")
    return got


def main():
    model = sys.argv[sys.argv.index("--model") + 1] if "--model" in sys.argv else "sonnet"
    runs = int(sys.argv[sys.argv.index("--runs") + 1]) if "--runs" in sys.argv else 1
    ts = tasks()
    misses, lines = [], []
    for run in range(runs):
        got = ask(model, ts)
        for i, (exp, task) in enumerate(ts, 1):
            chosen = set(got.get(i, []))
            subs = chosen - {"unschmuckify"}
            need, *allowed = exp.split("+")
            ok = (not chosen) if need == "none" else (need in subs and subs <= {need, *allowed})
            lines.append(f"{'ok  ' if ok else 'MISS'} run{run + 1} expected={exp:24} chose={sorted(chosen)}  {task}")
            if not ok:
                misses.append(lines[-1])
    open(os.path.join(HERE, "trigger-results.txt"), "w").write(
        f"model={model} runs={runs} tasks={len(ts)}\n" + "\n".join(lines) + "\n")
    print("\n".join(misses))
    total = len(ts) * runs
    print(f"trigger_test: {total - len(misses)}/{total} as expected (model {model})")
    return 1 if misses else 0


if __name__ == "__main__":
    sys.exit(main())
