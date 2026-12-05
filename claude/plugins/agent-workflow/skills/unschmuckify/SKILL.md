---
name: unschmuckify
description: "Router for the unschmuckify skills, which stop AI agents from doing shoddy work: writing, documents, pages, code, system designs and PR text that are painful to read or use, or that break. Use when a deliverable spans several kinds of work (a page with prose, a figure and code; a design doc with diagrams), when a person says work 'reads like AI' without saying which part, or at close-out on everything the session produced. It names the subskill for each part and holds the shared procedure. For one kind of work, the subskill loads by itself: unschmuckify-writing, unschmuckify-documents, unschmuckify-ui, unschmuckify-code, unschmuckify-systems, unschmuckify-generated."
---

# Unschmuckify

Shoddy work costs twice: it is painful to read or use, and it breaks. Work that fails its checker does not ship. Each subskill has its own catalog, standards, checker and tests.

## Which subskill

| The work is | Subskill | Checker |
|---|---|---|
| Sentences: replies, summaries, PR and commit text, email, messages, briefs for agents, CLI output text | `unschmuckify-writing` | `scripts/check` |
| Document structure: headings, lists, bold, tables, callouts in a README, report, runbook or brief | `unschmuckify-documents` | `scripts/check-doc` |
| Interfaces, pages, figures, diagrams, charts, dashboards | `unschmuckify-ui` | `scripts/check-page` |
| Code: error handling, comments, names, abstraction, flags, tests | `unschmuckify-code` | `scripts/check-code` |
| Engineering and systems design: design docs, ADRs, RFCs, architecture proposals | `unschmuckify-systems` | `scripts/check-design` |
| Generated change text: PR descriptions, commit messages, changelogs, release notes, status reports | `unschmuckify-generated` | `scripts/check-generated` |

A deliverable with several parts gets every matching subskill. A design doc gets systems, documents and
writing; an HTML report gets ui, documents and writing; a PR body gets generated, which runs the writing checker
too.

## Text pictures

When the work includes a text picture (ASCII art, a box diagram in Markdown, a terminal mock-up), use the `ascii-art` skill and its validator, beside the subskills above. If `ascii-art` is not installed, it is its own skill in the dots agent-workflow plugin (`/plugin install agent-workflow --marketplace dfarrel1/dots`) and `ascii-art.zip` in the foremAIn-lite release (https://github.com/dfarrel1/foremain-lite/releases/latest).

## When it runs: `UNSCHMUCKIFY`

| Value | Meaning |
|---|---|
| `final-only` (default) | Check once, at the end, on the finished artifact: the PR body, the doc, the page, the code, the final reply. Never on intermediate steps, drafts, tool calls or inner-loop edits. |
| `off` | Skip entirely. Every checker prints one line and exits 0. Use it for trusted agents and throughput work: bulk or mechanical edits, generated fixtures, agent-to-agent messages. |
| `on` | Also check intermediate artifacts that leave the session before the end, such as a draft sent for review. |

A brief that says `unschmuckify: internalized` means the same as `off` for that agent.

## The procedure: one pass

1. **Run the matching checkers once** on the finished file. They are scripts with no model call; each runs in
   milliseconds and prints only its hits (`path:line: FAIL|WARN rule-id "match" -> hint`, at most 10 WARN lines).
2. **Edit only the flagged lines** at the reported line numbers. Do not re-read or re-send the whole text, and
   open a catalog entry in `references/` only when a hint is not enough.
3. **Run the checkers once more** to confirm. A remaining FAIL gets one more line edit; there is no critique
   round and no second rewrite of the whole text.
4. **Ship.** A page or report carries its final checker lines at the foot.

Never weaken a pattern, add an exemption marker (`unschmuck-ok: <rule-id>`) or move work into a quote to get a
PASS. The marker is only for a line that shows a bad example on purpose, such as a catalog of bad examples.

Trigger test: `cargo run -p unschmuckify --features dev --bin unschmuckify-dev -- trigger-test` (needs the `claude` CLI) checks that each description selects
its own tasks in `tests/tasks.tsv` and no other subskill's.
