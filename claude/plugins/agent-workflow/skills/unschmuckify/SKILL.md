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

## Conventions: compare the work with the project's own rules

A project with a body of work has decided things: which languages it uses and where, how a component is laid
out, how errors are reported, what a deployment is allowed to hold, and often it has written those decisions
down as ADRs, design documents and contributor rules. Agents ignore all of it and write what is most familiar:
a Python script in a Rust and Go project, a helper inlined in a shell script, a second mechanism beside the one
the project already has, a new dependency where the standard library is the project's rule. The result reads as
fine on its own and passes every checker, because it is wrong only next to the project. This check is a
comparison, and it needs the project.

Before writing, and again on the finished work:

1. **Read the written rules.** The agent instructions (`AGENTS.md`, `CLAUDE.md`), `CONTRIBUTING.md`, the ADR
   index (for example `docs/adr/INDEX.md`) and the design document for the component being changed. Find the
   ones that govern this change and name them, with their number or path.
2. **Read the pattern in the code.** For the directory being changed: which languages its files are in
   (`git ls-files <dir> | sed 's/.*\.//' | sort | uniq -c | sort -rn`), how the nearest three sibling components
   are laid out, tested and wired into CI, and what they depend on.
3. **Compare, and name each departure.** A departure is any of: a language or runtime the directory does not
   already use; code in one language embedded in another (a Python or Node snippet inside a shell script, shell
   built inside a program); a new package manager, framework or dependency; a second way to do something the
   project already has one way to do; a default, name or address the project's rules say comes from
   configuration; anything an accepted ADR decides differently.
4. **Each departure is either removed or stated.** Remove it by writing the work the project's way. Keep it only
   when the project's way cannot do the job, and then say so where the reviewer will see it (the first lines of
   the reply and of the pull request): what departs, from which rule or pattern, and why. A departure from an
   accepted ADR is not kept by a note: it needs a new ADR that supersedes or amends the old one.
5. Without the rules or the surrounding code to read, say that this dimension cannot be checked. Never report it
   as passed.

"It was quicker", "it is what I know" and "the task was small" are not reasons. A small script in the wrong
language is how a second toolchain, its dependencies and its attack surface enter a project unreviewed.

The entries `ignored-convention` in `unschmuckify-code` and `ignored-decision` in `unschmuckify-systems` hold an
example each. A mechanical form of step 2 and 3 (a new file's language against its directory) is designed, not
built.

## The procedure: one pass

1. **Run the matching checkers once** on the finished file. They are scripts with no model call; each runs in
   milliseconds and prints only its hits (`path:line: FAIL|WARN rule-id "match" -> hint`, at most 10 WARN lines).
   Every kind of work also gets the register comparison and the conventions comparison above, by reading,
   since neither has a checker.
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
