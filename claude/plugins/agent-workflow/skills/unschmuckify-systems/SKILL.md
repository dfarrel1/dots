---
name: unschmuckify-systems
description: "Use when writing or reviewing an engineering or systems design: a design doc, ADR, RFC, architecture proposal, system plan or technology choice. Flags shoddy designs by LLM agents, judged by what breaks: no failure modes, checks that check nothing, options listed with no recommendation, open questions the writer could answer, buzzword architecture (microservices, Kafka, Kubernetes, event sourcing) with no load numbers, a service per noun, speculative generality, future-proof as a goal, big-bang rewrites. Not for code style (unschmuckify-code) or document layout alone (unschmuckify-documents)."
---

# Unschmuckify: systems

Engineering defects first, judged by what breaks: designs with no failure modes, checks that check nothing, load nobody measured. Then designs that defer the decision or add machinery no requirement needs. Checker: `scripts/check-design FILE` (Python standard library, no model call, milliseconds; prints only its
hits, exit 1 on any FAIL). Run it once on the finished work (`UNSCHMUCKIFY=final-only`, the default; `off` skips it). Fix only the
flagged lines, run it once more, ship. The shared procedure is in the `unschmuckify` router skill.

## Rules

- options-without-recommendation, buzzword-architecture (FAIL)
- decision-surfacing, future-proof-goal, microservice-per-noun, requirements-without-numbers, missing-diagram, big-bang-rewrite (WARN)
- speculative-generality, resume-driven-choice, layer-cake, premature-scale, check-theater: read by hand

Each rule id has an entry with a bad example, the reason, the fix and its source in `references/design.md`. Open
it only for a hit whose hint is not enough.

## Read by hand

- The doc states one recommendation and why the others lose.
- Requirements carry numbers: load, latency, size, users.
- Every component exists because a requirement needs it today (YAGNI); the design grows from a simple working system (Gall's law).

## Standards

Ousterhout, A Philosophy of Software Design; Gall's law (Systemantics); Fowler on YAGNI, MicroservicePremium and MonolithFirst; Design Docs at Google; Google SRE on monitoring; McKinley, Choose Boring Technology. Quoted, with links, in the Sources section of the catalog.

## Tests

`python3 scripts/tests/test_check_design.py`
