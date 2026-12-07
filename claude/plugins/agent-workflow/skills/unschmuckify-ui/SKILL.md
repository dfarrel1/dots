---
name: unschmuckify-ui
description: "Use when building or reviewing a user interface, web page, HTML report, dashboard, chart, SVG figure, diagram or illustration. Flags the shoddy pages and figures LLM agents make: decoration over information, gradients, emoji as icons, card soup, fake dashboards with invented numbers, inconsistent spacing, too many type sizes and colors, tiny text, placeholder copy, labels colliding, rainbow palettes, unlabeled arrows. Not for the wording on the page (unschmuckify-writing) or document structure (unschmuckify-documents)."
---

# Unschmuckify: UI and illustration

Pages and figures that decorate instead of inform. Checker: `scripts/check-page FILE.html|FILE.svg` (Node.js or the `unschmuckify` binary, no model call, milliseconds; prints only its
hits, exit 1 on any FAIL). Run it once on the finished work (`UNSCHMUCKIFY=final-only`, the default; `off` skips it). Fix only the
flagged lines, run it once more, ship. The shared procedure is in the `unschmuckify` router skill.

## Rules

- emoji-icons in headings and buttons, card in card, gradient text, tiny-text, placeholder-copy, spacing above 14 values (FAIL)
- gradient-soup, card-soup, inconsistent-spacing, too-many-type-sizes, too-many-colors, heavy-shadow, fake-dashboard, svg-tiny-text, label-collision, diagram-effects, rainbow-palette, unlabeled-arrow (WARN)
- decoration-over-information, over-sanitized, hero-filler, color-only-status, decorative-figure, legend-not-labels, false-3d, stock-metaphor and the rest: read by hand

Each rule id has an entry with a bad example, the reason, the fix and its source in `references/ui.md, references/illustrations.md, references/data.md`. Open
it only for a hit whose hint is not enough.


## Read by hand

- Every mark on the page carries data or a needed control (Tufte's data-ink).
- Numbers shown are real, with a period and a source.
- A meme, cartoon or satirical image keeps the register asked for: compare the ask, the generator prompt and the
  result, as the `unschmuckify` router's register check says (`over-sanitized` in `references/illustrations.md`).
- check-page reads source; the visualization skill's figlint renders the page and wins where they disagree.

## Tables

A page or report with a table also gets `unschmuckify-tables`: its `scripts/check` renders the page at 1440, 900
and 390 px and flags tables with too many columns for their width, paragraph cells, tall rows, code broken
mid-word and layouts that crush on a phone.

## Text pictures

When the work includes a text picture (ASCII art, a box diagram in Markdown, a terminal mock-up), use the `ascii-art` skill and its validator. This checker does not check the picture.

## Standards

Tufte, The Visual Display of Quantitative Information; Nielsen Norman Group usability heuristics (#8 aesthetic and minimalist design) and articles on cards, icons, modals and dashboards; Apple Human Interface Guidelines; Material Design 3; WCAG 2.2 (1.1.1, 1.4.1, 1.4.3, 1.4.11). Quoted, with links, in the Sources section of the catalog.

## Tests

`cargo test -p unschmuckify` in the foremain-lite repository runs the tests over this skill's `scripts/tests/` fixtures.
