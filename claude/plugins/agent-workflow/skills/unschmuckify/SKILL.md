---
name: unschmuckify
description: "Use before any text leaves for a person to read: a chat reply longer than a few lines, a status or close-out summary, a document, report or HTML page, a PR or commit message, an email or message, UI copy, CLI output. Also use when a person says a draft reads like AI, is vague, hedged, padded, sycophantic or full of jargon. Runs scripts/check, which flags the known LLM writing habits (\"not X, but Y\", \"I agree, but I have to push back\", fake balance, hedge stacks, \"great question\", \"it's worth noting\", tricolons, em-dash cascades, restating summaries, closing zingers, \"want me to...?\", \"your call\", vague safety concerns, \"to be precise\", \"I carefully reviewed\", \"here's the thing\") and blocks text that fails. Skip it for tool calls, code in progress and messages no person reads."
---

# Unschmuckify

Text that fails `scripts/check` does not ship. The checker finds the habits that make LLM writing hard to read
and easy to mock; `references/catalog.md` names each one with a real example, the reason it costs the reader, the
rewrite and the sources. `references/standards.md` gives the rules from the Google, Microsoft, Apple, US plain
language and Economist style guides and Orwell's six rules, each quoted with its source.

## Procedure

1. **Write the draft** to a file: the reply, page, PR body or message exactly as it will be sent.
2. **Run the checker:** `scripts/check <file>` (Markdown or text; `.html` is read as HTML; `-` reads stdin).
3. **Rewrite every FAIL.** Rewrite the sentence; do not delete the trigger word and leave the habit. The hint on
   each line says how, and the catalog entry of the same id shows a before and after.
4. **Read every WARN.** Keep the sentence only if it is the plainest way to say the fact (Orwell's rule 6).
   Otherwise rewrite it.
5. **Run the checker again.** Repeat 3 to 5 until it prints `check: PASS`.
6. **Read the five manual checks** below; the checker cannot see them.
7. **Ship.** For a page or report, put the final checker line at its foot.

Never ship text with a FAIL. Never weaken a pattern, add an exemption marker or move prose into a quote to get a
PASS. An exemption marker `unschmuck-ok: <rule-id>` is only for a line that quotes or shows the habit on purpose,
such as a catalog of bad examples.

## The manual checks

1. **Answer first.** The first sentence is the answer, the result or the decision.
2. **No session shorthand.** Every name, code and term is one the reader can look up (file, host, command, PR
   number) or is defined in the same text.
3. **Connected.** Each sentence follows from the question or the one before it.
4. **Status matches evidence.** "Done" means verified; say what was checked and how.
5. **Claims finished.** No sentence that sets up a consequence and stops.

## Three habits that matter most for an agent

- **decision-theater.** Asking the reader to choose something the writer could decide. Decide, do it, report it.
  Ask only what the reader alone can answer: money, people, policy, an irreversible act. Say what each answer does.
- **safety-theater.** A risk with no mechanism (`to be safe`, `could have unintended consequences`). Name the
  failure, what it breaks and how likely it is; then act, or ask the one question that settles it.
- **performed-rigor and self-praise.** `To be precise`, `honestly`, `I carefully reviewed`. Replace each with the
  number, the source or the file and line.

## Files

| File | What it holds |
|---|---|
| `scripts/check` | The checker. `--list` prints every rule; `--strict` fails on warnings too. Exit 1 on any FAIL. |
| `scripts/tests/test_check.py` | Tests: every bad sample fails with its expected rule, every good sample passes, every rule has a catalog entry. Run `python3 scripts/tests/test_check.py`. |
| `scripts/tests/corpus.tsv` | The samples, including real sentences from agent transcripts with names removed. |
| `references/catalog.md` | The habits, one entry per checker rule, plus the manual ones. |
| `references/standards.md` | The style guide rules, quoted and cited, mapped to checker rules. |
| `references/words.tsv` | Idioms and session words the checker warns on, each with its plain wording. |
| `references/known-terms.tsv` | Acronyms the checker treats as known. |
| `references/<domain>.md` | Extra habits for one kind of deliverable: documents, messages, commits-and-prs, code, illustrations, data, ui, terminal, briefs. Open the one for the work at hand. |

Related skills: `design-work` for the intent and structure of design documents, `visualization` for figures.
