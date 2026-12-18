---
name: unschmuckify-systems
description: "Use when writing or reviewing an engineering or systems design: a design doc, ADR, RFC, architecture proposal, system plan or technology choice. Flags shoddy designs by LLM agents, judged by what breaks: no failure modes or rollback, checks that check nothing, retries with no budget, config sprawl, options listed with no recommendation, open questions the writer could answer, buzzword architecture (microservices, Kafka, Kubernetes, event sourcing) with no load numbers, a service per noun, speculative generality, future-proof as a goal, big-bang rewrites. Not for code style (unschmuckify-code) or document layout alone (unschmuckify-documents)."
---

# Unschmuckify: systems

Engineering defects first, judged by what breaks: a design that never says what fails or how to roll back, a
health check that cannot fail, retries that multiply load during an outage, settings nobody can explain, a rewrite
cut over in one step, load nobody measured. Then designs that defer the decision or add machinery no requirement
needs.

Checker: `scripts/check-design FILE` (Node.js or the `unschmuckify` binary, no model call, milliseconds; prints only its hits,
exit 1 on any FAIL). Run it once on the finished work (`UNSCHMUCKIFY=final-only`, the default; `off` skips it).
Fix only the flagged lines, run it once more, ship. The shared procedure is in the `unschmuckify` router skill.
Where a mistake can be found mechanically, the checker finds it and CI can block it: its exit status fails a CI
step on any FAIL.

## Rules

- FAIL: no-failure-modes, options-without-recommendation, buzzword-architecture
- WARN: check-theater, retry-without-budget, config-sprawl, big-bang-rewrite, requirements-without-numbers, decision-surfacing, future-proof-goal, microservice-per-noun, missing-diagram
- Read by hand: ignored-decision (first: the comparison with the project's own rules, in the `unschmuckify`
  router), speculative-generality, resume-driven-choice, layer-cake, premature-scale

Each rule id has an entry in `references/design.md`: an example, what breaks, the fix and its source. Open it
only for a hit whose hint is not enough.

## Read by hand

- The design names the accepted decisions and principles it stands on (ADR numbers, design documents), and where
  it departs from one it says so and supersedes or amends that decision. It does not restate the project's
  architecture from scratch or pick a tool the project has already decided against.
- Each part that can fail has a stated symptom, detection and rollback.
- The doc states one recommendation and why the others lose; requirements carry numbers.
- Every component exists because a requirement needs it today (YAGNI); the design grows from a simple working
  system (Gall's law), one part at a time.

## Standards

Google SRE (monitoring, cascading failures); Ousterhout; Gall's law; Fowler on YAGNI and MonolithFirst; Spolsky
on rewrites; Twelve-Factor App; Design Docs at Google; McKinley, Choose Boring Technology. Quoted, with links, in
the Sources section of the catalog.

## Tests

`cargo test -p unschmuckify` in the foremain-lite repository runs the tests over this skill's `scripts/tests/` fixtures.
