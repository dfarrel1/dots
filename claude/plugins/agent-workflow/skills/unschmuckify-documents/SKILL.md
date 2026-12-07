---
name: unschmuckify-documents
description: "Use when structuring or reviewing the layout of a document a person will read in Markdown or HTML: a README, report, runbook, handbook, brief, guide or wiki page. Flags the shoddy formatting LLM agents put in documents: bullet fragments instead of prose, bold on every line, a heading over every sentence or two, tables that should be prose and prose that should be a table, nested lists, emoji headings, Overview/Summary/Conclusion sections that restate, callouts everywhere. Not for sentence wording (unschmuckify-writing), page visuals (unschmuckify-ui) or design decisions (unschmuckify-systems)."
---

# Unschmuckify: documents

Document structure that hides the content: fragments for prose, bold for emphasis everywhere, headings in place of paragraphs, and summaries that repeat the document. Checker: `scripts/check-doc FILE` (Node.js or the `unschmuckify` binary, no model call, milliseconds; prints only its
hits, exit 1 on any FAIL). Run it once on the finished work (`UNSCHMUCKIFY=final-only`, the default; `off` skips it). Fix only the
flagged lines, run it once more, ship. The shared procedure is in the `unschmuckify` router skill.

## Rules

- bullet-fragmentation, bold-everywhere, heading-per-sentence, emoji-headings, summary-sandwich (FAIL)
- inline-header-list, table-should-be-prose, nested-bullets, header-soup, restating-section, rule-separators, callout-overuse, structure-first (WARN)
- prose-should-be-table and the content entries: read by hand

Each rule id has an entry with a bad example, the reason, the fix and its source in `references/documents.md`. Open
it only for a hit whose hint is not enough.


## Read by hand

- The first paragraph is the answer or the purpose.
- A comparison of 3 or more things on 3 or more attributes is a table.
- Each heading states what its section says.

## Tables

This skill decides whether content is a table or prose. How a table is laid out (columns for the width, cell
length, code that breaks mid-word, phone layout) is `unschmuckify-tables`; run its `scripts/check` on any
document with a table.

## Text pictures

When the work includes a text picture (ASCII art, a box diagram in Markdown, a terminal mock-up), use the `ascii-art` skill and its validator. This checker does not check the picture.

## Standards

Google developer documentation style guide (lists, headings, tables, text formatting, notices), Microsoft Writing Style Guide, Wikipedia "Signs of AI writing". Quoted, with links, in the Sources section of the catalog.

## Tests

`cargo test -p unschmuckify` in the foremain-lite repository runs the tests over this skill's `scripts/tests/` fixtures.
