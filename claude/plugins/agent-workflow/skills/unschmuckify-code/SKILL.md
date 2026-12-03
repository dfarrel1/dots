---
name: unschmuckify-code
description: "Use when writing, reviewing or cleaning up finished code before a commit or PR, in any language. Flags the shoddy code LLM agents write, judged by what breaks: errors that pass silently (try/except or catch blocks that swallow them), weakened or hollow tests, stubs that ship, comments that narrate the obvious or the session, apology comments, dead flags and commented-out code, needless abstraction (an interface or factory for one class), over-configuration, defensive checks for impossible cases, print debugging. Not for PR or commit text (unschmuckify-generated) or architecture (unschmuckify-systems)."
---

# Unschmuckify: code

Engineering defects first, judged by what breaks: errors that pass silently, weakened tests, stubs that ship. Then code that explains itself badly or carries machinery nothing uses. Checker: `scripts/check-code FILE|DIR` (Python standard library, no model call, milliseconds; prints only its
hits, exit 1 on any FAIL). Run it once on the finished work (`UNSCHMUCKIFY=final-only`, the default; `off` skips it). Fix only the
flagged lines, run it once more, ship. The shared procedure is in the `unschmuckify` router skill.

## Rules

- apology-comment, swallowed-error, dead-flag, placeholder (FAIL)
- log-and-rethrow, vague-error, narrating-comment, session-comment, vcs-comment, filler-docstring, print-debug, decorated-log, needless-abstraction, over-configuration, defensive-impossible, hollow-test, silenced-test (WARN)
- scope-creep, reinvented-stdlib, session-vocabulary, clever-name: read by hand

Each rule id has an entry with a bad example, the reason, the fix and its source in `references/code.md`. Open
it only for a hit whose hint is not enough.

## Read by hand

- Every error is handled, returned or deliberately ignored with the reason.
- A comment says why, in terms the reader can check.
- Names come from the domain, not from the conversation.

## Standards

Google Python, Go and Java style guides; Go proverbs; PEP 20; qntm on Clean Code; Muratori, Clean Code, Horrible Performance; Ousterhout and Martin on comments and module depth. Quoted, with links, in the Sources section of the catalog.

## Tests

`python3 scripts/tests/test_check_code.py`
