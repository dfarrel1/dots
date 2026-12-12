---
name: unschmuckify-code
description: "Use when writing, reviewing or cleaning up finished code before a commit or PR, in any language. Flags the shoddy code LLM agents write, judged by what breaks: errors that pass silently (try/except or catch blocks that swallow them), silent fallbacks to defaults, skipped or weakened tests, sleeps and retries that hide races, unpinned versions, hardcoded home paths, GNU-only flags, health checks that always return 200, copied-and-diverged code, stubs that ship, comments that narrate the obvious or the session, apology comments, dead flags and commented-out code, needless abstraction (an interface or factory for one class), over-configuration, defensive checks for impossible cases, print debugging. Not for PR or commit text (unschmuckify-generated) or architecture (unschmuckify-systems)."
---

# Unschmuckify: code

Engineering defects first, judged by what breaks: a failure that passes silently, a missing setting replaced by a
production default, a test skipped to go green, a sleep that hides a race, a dependency that changes under you, a
path that exists only on one laptop. Then code that explains itself badly or carries machinery nothing uses.

Checker: `scripts/check-code FILE|DIR` (Node.js or the `unschmuckify` binary, no model call, milliseconds; prints only its hits,
exit 1 on any FAIL). It reads source files and also CI YAML, Dockerfiles, requirements files, pyproject.toml,
package.json, Cargo.toml and config files. Run it once on the finished work (`UNSCHMUCKIFY=final-only`, the
default; `off` skips it). Fix only the flagged lines, run it once more, ship. The shared procedure is in the
`unschmuckify` router skill.

Where a mistake can be found mechanically, the checker finds it and CI can block it: `ci/unschmuckify-code.yml`
runs check-code on the files a pull request changes and fails the job on any FAIL. Set `CHECK_CODE` to the
script's path and add the `check-code` check to the branch's required status checks.

## Rules

- FAIL: swallowed-error, silent-fallback, test-weakening, unpinned-version, hardcoded-path, placeholder, dead-flag, apology-comment
- WARN: sleep-in-test, retry-masking, always-ok-check, env-assumption, copied-and-diverged, silenced-test, hollow-test, defensive-impossible, needless-abstraction, over-configuration, log-and-rethrow, vague-error, print-debug, narrating-comment, session-comment, vcs-comment, filler-docstring, decorated-log
- Read by hand: ignored-convention (first: the comparison with the project's own rules, in the `unschmuckify`
  router), scope-creep, reinvented-stdlib, session-vocabulary, clever-name; deleted assertions in the diff

Each rule id has an entry in `references/code.md`: a real example, what breaks, the fix and its source. Open it
only for a hit whose hint is not enough.

## Standards

Google SRE (monitoring, cascading failures); Google Testing Blog on flaky tests; Fowler on non-determinism in
tests; Twelve-Factor App (config, dependencies); OpenSSF Scorecard and GitHub on pinning; Google style guides;
Go proverbs; PEP 20. Quoted, with links, in the Sources section of the catalog.

## Tests

`cargo test -p unschmuckify` in the foremain-lite repository runs the tests over this skill's `scripts/tests/` fixtures.
