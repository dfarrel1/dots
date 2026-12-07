---
name: unschmuckify
description: "Router for the unschmuckify skills, which stop AI agents from doing shoddy work: writing, documents, pages, code, system designs and PR text that are painful to read or use, or that break. Use when a deliverable spans several kinds of work (a page with prose, a figure and code; a design doc with diagrams), when a person says work 'reads like AI' without saying which part, or at close-out on everything the session produced. It names the subskill for each part and holds the shared procedure. For one kind of work, the subskill loads by itself: unschmuckify-writing, unschmuckify-documents, unschmuckify-ui, unschmuckify-tables, unschmuckify-code, unschmuckify-systems, unschmuckify-generated."
---

# Unschmuckify

Shoddy work costs twice: it is painful to read or use, and it breaks. Work that fails its checker does not ship. Each subskill has its own catalog, standards, checker and tests.

## Which subskill

| The work is | Subskill | Checker |
|---|---|---|
| Sentences: replies, summaries, PR and commit text, email, messages, briefs for agents, CLI output text | `unschmuckify-writing` | `scripts/check` |
| Document structure: headings, lists, bold, tables, callouts in a README, report, runbook or brief | `unschmuckify-documents` | `scripts/check-doc` |
| Interfaces, pages, figures, diagrams, charts, dashboards | `unschmuckify-ui` | `scripts/check-page` |
| Tables in HTML, Markdown, a PDF or a page: columns, cell length, broken code, phones | `unschmuckify-tables` | `scripts/check` |
| Code: error handling, comments, names, abstraction, flags, tests | `unschmuckify-code` | `scripts/check-code` |
| Engineering and systems design: design docs, ADRs, RFCs, architecture proposals | `unschmuckify-systems` | `scripts/check-design` |
| Generated change text: PR descriptions, commit messages, changelogs, release notes, status reports | `unschmuckify-generated` | `scripts/check-generated` |

A deliverable with several parts gets every matching subskill. A design doc gets systems, documents and
writing; an HTML report gets ui, documents and writing; a PR body gets generated, which runs the writing checker
too. Any of them that contains a table also gets tables.

## Text pictures

When the work includes a text picture (ASCII art, a box diagram in Markdown, a terminal mock-up), use the `ascii-art` skill and its validator, beside the subskills above. If `ascii-art` is not installed, it is its own skill in the dots agent-workflow plugin (`/plugin install agent-workflow --marketplace dfarrel1/dots`) and `ascii-art.zip` in the foremAIn-lite release (https://github.com/dfarrel1/foremain-lite/releases/latest).

## When it runs: `UNSCHMUCKIFY`

| Value | Meaning |
|---|---|
| `final-only` (default) | Check once, at the end, on the finished artifact: the PR body, the doc, the page, the code, the final reply. Never on intermediate steps, drafts, tool calls or inner-loop edits. |
| `off` | Skip entirely. Every checker prints one line and exits 0. Use it for trusted agents and throughput work: bulk or mechanical edits, generated fixtures, agent-to-agent messages. |
| `on` | Also check intermediate artifacts that leave the session before the end, such as a draft sent for review. |

A brief that says `unschmuckify: internalized` means the same as `off` for that agent.

## Register: compare the output with the ask

Satire, a meme, a joke, blunt critique, a protest of waste and a deliberately rough voice carry their point in the
edge, and agents sand it off. The sanded version reads as fine on its own: polite, balanced, tidy, explained. It
is wrong only next to what the person asked for, so no checker and no rule applied to the output alone can find
it. This check is a comparison, and it needs the ask.

1. Get the person's own words for the piece, verbatim, never a paraphrase. State in one line the register they ask
   for: "brash meme, uncouth, ironic", "blunt critique", "neutral reference".
2. Read the output against that line. Did it keep the register, or drift toward polite, balanced, tidy or
   explained? Name each place it drifted, quoting the ask and the output side by side.
3. For an image, compare the prompt sent to the generator with the ask (agents add "friendly, clean, professional"
   to prompts unasked), then the result with the prompt.
4. Without the original ask, say that this dimension cannot be checked. Never report it as passed.

The signs in `unschmuckify-writing` and `unschmuckify-ui` (`over-sanitized`), such as a caveat after a joke, a
euphemism in place of an insult or a disaster drawn tidy, are hints of where to look, never the test.

When the ask is brash, rough, uncouth or ironic, deliver that register in full, with no disclaimer, softener or
"balance". The real limits stay: nothing hateful, sexual, demeaning to real people, or deceptive. Those are the
only reasons to hold back; a preference for politeness is not one.

## The procedure: one pass

1. **Run the matching checkers once** on the finished file. They are scripts with no model call; each runs in
   milliseconds and prints only its hits (`path:line: FAIL|WARN rule-id "match" -> hint`, at most 10 WARN lines).
   Every kind of work also gets the register comparison above, by reading, since it has no checker.
2. **Edit only the flagged lines** at the reported line numbers. Do not re-read or re-send the whole text, and
   open a catalog entry in `references/` only when a hint is not enough.
3. **Run the checkers once more** to confirm. A remaining FAIL gets one more line edit; there is no critique
   round and no second rewrite of the whole text.
4. **Ship.** A page or report carries its final checker lines at the foot.

Every page or document an agent publishes runs `unschmuckify-writing` before it ships, headings and kickers
included (its `brief-echo` rule; pass the ask with `--brief` when you have it).

Never weaken a pattern, add an exemption marker (`unschmuck-ok: <rule-id>`) or move work into a quote to get a
PASS. The marker is only for a line that shows a bad example on purpose, such as a catalog of bad examples.

Trigger test: `cargo run -p unschmuckify --features dev --bin unschmuckify-dev -- trigger-test` (needs the `claude` CLI) checks that each description selects
its own tasks in `tests/tasks.tsv` and no other subskill's.
