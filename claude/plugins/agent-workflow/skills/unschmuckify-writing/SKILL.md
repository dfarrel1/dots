---
name: unschmuckify-writing
description: "Use before sentences leave for a person to read: a chat reply longer than a few lines, an email or message, a review comment, help text, UI or CLI wording, a brief for another agent. Also use when a person says text reads like AI, is vague, hedged, padded, sycophantic or full of jargon. Flags the shoddy sentences LLM agents write: \"not X, but Y\", \"I agree, but I have to push back\", fake balance, hedge stacks, \"great question\", \"it's worth noting\", tricolons, em-dash cascades, restating summaries, closing lines, \"want me to...?\", \"your call\", vague safety concerns, \"to be precise\", \"I carefully reviewed\", \"here's the thing\". Not for PR descriptions, commits, changelogs or status reports (unschmuckify-generated), document layout (unschmuckify-documents) or code."
---

# Unschmuckify: writing

Sentences that perform instead of inform. Checker: `scripts/check FILE` (Markdown or text; `.html` is read as
HTML; `-` reads stdin). Node.js or the `unschmuckify` binary, no model call, milliseconds; prints only its hits and at most
10 WARN lines; exit 1 on any FAIL. Run it once on the finished text (`UNSCHMUCKIFY=final-only`, the default;
`off` skips it), fix only the flagged lines, run it once more, ship. The shared procedure is in the
`unschmuckify` router skill.

## Rules

- FAIL: not-x-but-y, agree-then-push-back, fake-balance ("that said"), hedge-stack, sycophancy, signpost-filler,
  restating-summary, closing-zinger, closing-offer, decision-theater, needless-question, safety-theater,
  performed-rigor, self-praise, passive-evasion, heres-the-thing, staccato, apology-loop, em-dash (two in one
  sentence), chatbot-disclaimer, email-opener, suspense-pivot, brief-echo (on a heading, kicker or short line).
- WARN: tricolon, slop-vocabulary, weak-words, wordy-phrase, pre-announce, there-is, jargon, undefined-acronym,
  unexplained-code, listicle, whether-youre, claude-tics, formal-connective, exclamation, emoji-decoration,
  bold-lead-in, title-case-heading, colon-title, brief-echo (the same words in body text).
- `scripts/check --list` prints every rule with its fix hint.

## Headings say what the section says

A heading, kicker or label states the content of its section. It never names the reader type the requester asked
for ("the enthusiast", "the deep diver", "the busy reader", "executives") or the shape of the brief ("the long
version", "the short version", "as requested", "per your brief"). The requester's words describe the job; the
reader needs the subject. Before a page or document ships, read every heading and kicker against the brief and
rewrite any that echo it.

- Bad: "For the enthusiast and the deep diver: The long version"
- Good: "How it works, and what changed this month"
- Bad: "This section is for experts."
- Good: "Why error correction sets the qubit count"

`scripts/check --brief BRIEF FILE` also fails any run of six or more consecutive words copied from the brief,
the prompt or the ask the text was written from.

Each rule id has an entry in `references/catalog.md` with a real example, the reason, the rewrite and sources.
Open it only for a hit whose hint is not enough.

## Read by hand

1. Answer first: the first sentence is the answer, the result or the decision.
2. No session shorthand: every name, code and term can be looked up or is defined in the text.
3. Each sentence follows from the one before.
4. Status matches the evidence: say what was checked and how.
5. Every claim is finished.
6. The register matches the ask: compare the text with the person's own words, as the `unschmuckify` router's
   register check says (`over-sanitized` in the catalog).

## Files

| File | What it holds |
|---|---|
| `references/catalog.md` | The shoddy sentences, one entry per rule, with sources. |
| `references/standards.md` | Rules quoted from the Google, Microsoft, Apple, US plain language and Economist style guides and Orwell. |
| `references/community-complaints.md` | What 3,140 Hacker News comments complain about in shoddy AI-written text, by theme, with counts and method. |
| `references/words.tsv`, `known-terms.tsv` | Idioms and session words to warn on; acronyms treated as known. |
| `references/messages.md`, `briefs.md`, `terminal.md`, `commits-and-prs.md` | More shoddy writing in messages, agent briefs, CLI output and review comments. |
| `scripts/tests/corpus.tsv` | 102 samples, 17 from agent transcripts and 22 from the Hacker News themes, and the `brief-fixtures/` pair for `--brief`. `cargo test -p unschmuckify` in the foremain-lite repository runs the tests over this skill's `scripts/tests/` fixtures. |
