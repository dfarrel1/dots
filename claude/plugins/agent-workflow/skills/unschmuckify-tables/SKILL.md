---
name: unschmuckify-tables
description: "Use whenever a table is written, generated or reviewed, in HTML, Markdown, a PDF, a report, a docs page or a dashboard, before it ships. Stops the badly laid-out tables LLM agents make: too many columns for the width, paragraph-long cells, rows twenty lines tall, code identifiers broken mid-word by overflow-wrap:anywhere, links shown as raw paths, cells that say 'same as hop 4', empty columns, left-aligned numbers, wrapping headers, tables that crush on a phone. First decides whether the content should be a table at all. Runs scripts/check, which renders the page at 1440, 900 and 390 px and flags each table. Not for whether a document needs a table versus prose overall (unschmuckify-documents) or the rest of a page's design (unschmuckify-ui)."
---

# Unschmuckify: tables

A table is for comparing items on the same attributes, read across a row and down a column. It fails when the
width cannot hold its columns, when cells hold paragraphs, or when its code and links break. Checker:
`scripts/check PAGE.html|URL|FILE.md` (Node.js 18+; HTML and URLs also need Playwright with Chrome or
Chromium). It prints only its hits and exits 1 on any FAIL. Run it once on the finished work
(`UNSCHMUCKIFY=final-only`, the default; `off` skips it), fix the flagged tables, run it once more, ship. The
shared procedure is in the `unschmuckify` router skill.

## 1. Should it be a table?

| The content is | Use |
|---|---|
| Several items compared on the same attributes | a table |
| One record with many fields | a definition list (`<dl>`, or `Field: value` lines) |
| Items that each need a long explanation | a short table, then a detail section per item; or cards; or `<details>` rows |
| A sequence of steps | a numbered list |

## 2. Rules

**Columns fit the width.** At most one column per 175 px of the space the table gets: 4 in a 700 px text
column, 6 in 1200 px. Over that, transpose it, split it into two tables, or put it in a scroll container
(`overflow-x:auto`) with a sticky first column (`position:sticky; left:0`). Measure the text column, not the
window: a docs page at 1440 px can give its tables 780 px.

**Cells are short.** About 12 words. Anything longer goes to a detail row, a numbered note under the table, or
the text around it. A row is at most 4 lines tall at desktop width.

**Code never breaks mid-token.** On `code` in tables: `word-break:normal; overflow-wrap:normal`, never
`overflow-wrap:anywhere` or `word-break:break-all`. Long identifiers get break points after `_ . /` with
`<wbr>` (`goat_<wbr>zenoh_<wbr>connect_<wbr>endpoints`), or the code column gets a `min-width`.

**Every cell stands alone.** A cell that says "same as hop 4" or "ditto" makes the reader scroll
back: repeat the value, or move it into one note the rows share.

**Numbers** are right-aligned with `font-variant-numeric:tabular-nums`. **Units** go in the header once
("Round trip (ms)"), not in every cell.

**Headers** are a few words and `white-space:nowrap`. A header that needs a sentence is a sign the column needs
explaining in the text.

**Links** sit in their own short column, with readable text ("deploy role defaults"), never a raw path,
URL or identifier as the link text.

**Phones.** Below about 600 px a table with more than two or three columns stacks each row into a labeled card
(`display:block` on `tr` and `td`, the header as `td::before { content: attr(data-label) }`), or scrolls with a
sticky first column.

**Scanning.** A table over 6 rows gets a light rule between rows or zebra stripes.

**Order.** State the sort order in the sentence before the table ("sorted by round trip, fastest first").

**No empty columns.** A column with no values, or only dashes, is deleted.

## 3. The checker

`scripts/check` renders HTML at 1440, 900 and 390 px (`--widths` changes them) and reads Markdown statically
(`--md-width`, default 880 px, sets the column budget). Each hit is one line:

```
SOURCE table T row R col C (HEADER): FAIL|WARN rule-id "match" -> fix [widths]
```

Row 0 is the header. `scripts/check --list` prints every rule with its fix.

| Rule | Level | Fires when |
|---|---|---|
| `column-budget` | FAIL | over one column per 175 px, and not in a scroller with a sticky first column |
| `cell-words` | FAIL over 20 words, WARN over 12 | a body cell is a paragraph |
| `row-height` | FAIL over 6 lines, WARN over 4 | a rendered row is that tall at desktop width |
| `code-break` | FAIL | `<code>` wraps mid-token, not at `_ . / - :` or `<wbr>` |
| `code-break` (Markdown) | WARN | a code token of 25 or more characters in a cell |
| `overflow-unscrolled` | FAIL | runs past the window or is clipped, and nothing scrolls it |
| `phone-layout` | FAIL | at 390 px: over budget, rows crushed, no stacking or scroll |
| `empty-column` | FAIL | every body cell in a column is empty or a dash |
| `back-reference` | FAIL | a cell says "same as hop 4" or "ditto" |
| `narrow-column` | WARN | a column under 64 px wide whose text wraps |
| `header-wrap` | WARN | a header wraps or runs over 4 words |
| `number-align` | WARN | a numeric column is not right-aligned with tabular figures |
| `unit-in-cells` | WARN | every number in a column carries the same unit |
| `link-text` | WARN | a link's text is a raw path, URL or identifier |
| `no-sticky-column` | WARN | the table scrolls sideways and its first column scrolls away |
| `no-row-separation` | WARN | over 6 rows with no rules or stripes |

Other unschmuckify skills call it on any page or document that has a table:
`<skills>/unschmuckify-tables/scripts/check FILE`.

## Read by hand

- The table compares items on the same attributes; otherwise it is a list, a definition list or prose.
- The sort order is stated.
- The first column names the item, so a row read alone makes sense.

## Tests

`python3 scripts/tests/test_check.py` runs the checker over `scripts/tests/fixtures/`: every `bad_<rule>*`
fixture must report its rule, every `good_*` fixture must report no FAIL. `bad_column-budget__hop-table.html`
reproduces a six-column hop table from a security notes page, with its 780 px column and
`overflow-wrap:anywhere` on code.
