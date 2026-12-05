---
name: unschmuckify-generated
description: "Use whenever a PR description, commit message, changelog entry, release note or status report is written, generated or reviewed, by an agent or a person, before it is posted, pushed or sent. Runs scripts/check-generated, which blocks the shoddy change text AI agents generate, the kind that leaves a reader unable to say what changed: no opening that orients the reader, file-by-file dumps, every line restated as a bullet, internal codes and shas, emoji headings, empty template sections, ticked test plans with no command, release notes that list commits, \"various fixes and improvements\", buried breaking changes. Do not use for ordinary prose, documents, design docs, code or chat replies; unschmuckify-writing covers prose."
---

# Unschmuckify generated change text

**The rule:** a reader who was not there can orient in the first two sentences: what changed, why it matters to
them, what to do. Detail follows for those who need it.

## Procedure

1. Write the text to a file exactly as it will be posted.
2. Run `scripts/check-generated --kind pr|commit|changelog|release|status --diff-lines N FILE` (kind is guessed
   when omitted; `-` reads stdin; `N` is additions plus deletions).
3. Rewrite every FAIL. Read `references/catalog.md` only for the entry of a rule that fired.
4. Run it again until it prints `check: PASS`. Never ship a FAIL.
5. Manual checks: the description matches the final diff; it says the problem it solves; it reads without
   opening another document.

`UNSCHMUCKIFY=off` skips the check for an agent already trusted not to write this, or a loop that must not
pause; the CI check runs regardless. Output is hits only: every FAIL, at most 10 WARN (`--all` for the rest).
A line carrying `unschmuck-ok: <rule-id>` is exempt from that rule, for text that shows a bad example on purpose.

## Text pictures

When the work includes a text picture (ASCII art, a box diagram in Markdown, a terminal mock-up), use the `ascii-art` skill and its validator. This checker does not check the picture.

## CI check (optional)

Copy `ci/unschmuckify-pr.yml` to `.github/workflows/`, copy `scripts/check-generated`, `run.mjs` and
`unschmuckify.wasm.gz` into the repository, and set `CHECK_GENERATED` at the top of the workflow to its path. It reports without blocking; the comment at the top
says how to make it required.

## Files

| File | What it holds |
|---|---|
| `scripts/check-generated` | The checker. `--list` prints every rule and threshold; `--strict` fails on warnings; exit 1 on FAIL. Also runs the prose checker of `unschmuckify-writing` unless `--no-prose`. |
| `scripts/tests/fixtures/` | Test fixtures, most of them real PRs, commits and bus lines with names removed; `cargo test -p unschmuckify` runs them. |
| `references/catalog.md` | One entry per rule: a real example, why it costs the reader, the rewrite, the source. |
| `references/standards.md` | Keep a Changelog, Conventional Commits, Google, the Linux kernel, GitHub and cbea.ms, quoted and mapped to rules. |
| `ci/unschmuckify-pr.yml` | GitHub Actions template that checks PR bodies and CHANGELOG.md. |
