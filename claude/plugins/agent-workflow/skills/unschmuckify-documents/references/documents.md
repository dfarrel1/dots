# Documents, reports, briefs and pages

The reader is a cold reader: a colleague, a manager, a partner, a reviewer. They have minutes, they were not in
the session, and they read to decide or act. Often the document goes out under someone else's name.

Each entry uses the format of `catalog.md`. The heading id is the rule id that `scripts/check-doc` prints. FAIL
means the checker blocks the document; WARN asks for a second look; manual means the writer checks it by reading.
Shoddy sentences (contrast framing, filler, the restating sentence, fragment lists inside a paragraph) are
in `catalog.md` and `scripts/check`. Examples marked *(transcript)* are from Markdown that agents wrote in this
operator's sessions, with names removed. For how to set the intent and structure of a design document, load the
`design-work` skill; for design content, see `design.md`.

Run it with `scripts/check-doc FILE` (Markdown, or HTML by extension). `--list` prints every threshold.

## Formatting

### bullet-fragmentation: a document made of fragments *(FAIL over 60% short bullets; WARN over 40%)*
- Bad: "## Benefits\n- Faster deploys\n- Less toil\n- Better visibility\n- Lower cost\n- Happier team"
- Why: Wikipedia's "Signs of AI writing" lists "Frequently presenting information in inline-header vertical
  lists" as cleanup work [WP:AISTYLE]. Fragments drop the verbs and the because, so the reader has to guess how the items relate.
- Fix: "Deploys take 4 minutes instead of 40 because the build cache is shared, so the on-call engineer no longer
  waits on each release."
- Keep a list for steps, files, commands and items a reader ticks off. The checker counts bullets of 8 words or
  fewer against all text lines.

### bold-everywhere: bold on every other phrase *(FAIL over 4 bold spans per 100 words; WARN over 2)*
- Bad: "The **cache** cuts **latency** by **40%** and makes **deploys** **safer**."
- Bad: "- The router config is **JSON5**, about 90 lines.\n- **You do not hand-write it.**" *(transcript)*
- Why: Google: "Use bold formatting ... only for UI elements and run-in headings" and "When you need to add
  emphasis to indicate importance, use italics, not bold or underline" [Google format]. Wikipedia lists "Overuse
  of boldface in prose" [WP:AISTYLE]. When everything is bold, nothing stands out.
- Fix: "The cache cuts page latency from 300 ms to 180 ms." Bold one word only if a reader must not miss it.

### inline-header-list: bullets that each start with a bold label *(WARN at 6 in a row)*
- Bad: "- **Speed:** It is fast.\n- **Cost:** It is cheap.\n- **Security:** It is secure." (and three more)
- Why: The same Wikipedia cleanup item: "inline-header vertical lists" [WP:AISTYLE]. A run of labels stands in for the
  reasoning that would connect them.
- Fix: If each item has the same attributes, make a table. Otherwise write the paragraph.
- Fine for a glossary of terms. Microsoft endorses a bold term followed by its definition [MS lists].

### heading-per-sentence: a heading over every sentence or two *(FAIL at 3 such sections, a third of the total)*
- Bad: "## Purpose\nThis adds caching.\n## Scope\nOnly the read path.\n## Owner\nThe platform team."
- Why: Google: "Make sure headings are followed by content" [Google headings]. A heading per sentence breaks
  one line of thought into labeled scraps, and the reader loses the connections between them.
- Fix: "The platform team adds a cache to the read path only." One heading over the paragraph, or none.

### table-should-be-prose: a two-column table of label and sentence *(WARN)*
- Bad: "| Aspect | Description |\n| Purpose | This service handles all user login requests for the app. |"
- Why: Google: "Use tables only to present two-dimensional data" and use one when "Each item is three or more
  pieces of related data" [Google tables]. A label and a sentence is one dimension in a grid.
- Fix: Write the rows as sentences, or as a list if a reader scans them.

### prose-should-be-table: a paragraph comparing items across attributes *(manual)*
- Bad: "Postgres costs $40 a month, takes 2 ms per read and has backups; SQLite costs nothing, takes 0.1 ms and has no backups; DynamoDB costs $25, takes 8 ms and has backups."
- Why: The same Google rule from the other side: three or more items, each with three or more pieces of data, is
  a table [Google tables]. In a paragraph the reader has to build the grid in their head.
- Fix: A table with one row per item and one column per attribute, then one sentence that states the choice.

### nested-bullets: lists nested four levels deep *(WARN)*
- Bad: "- Backend\n  - Services\n    - Auth\n      - Tokens"
- Why: Microsoft: "Keep lists shallow. Typically, use no more than three levels, including the top level" and
  "Don't nest a list just to add detail to an item" [MS lists].
- Fix: Use headings for the top levels, or write the detail as a sentence under its item.

### emoji-headings: emoji in headings *(FAIL)*
- Bad: "## 🚀 Overview\n## ✅ Benefits\n## ⚠️ Risks"
- Why: Wikipedia's "Signs of AI writing" lists "Affixing emoji at the beginning of section titles or list
  entries" as cleanup work [WP:AISTYLE]. The emoji adds nothing the heading text does not say.
- Fix: "## Risks"

### header-soup: several title headings, or skipped levels *(WARN)*
- Bad: "# Design\n# Background\n#### Details"
- Why: Google: "only use a level-1 heading once on a page" and "Don't skip levels of the heading hierarchy"
  [Google headings]. Screen readers and tables of contents depend on the order.
- Fix: One H1 for the title. Step down one level at a time.

### restating-section: a closing or opening section that repeats the body *(WARN)*
- Bad: "## Key takeaways\n- Caching makes reads faster.\n- The design is simple."
- Why: Wikipedia on summary paragraphs: "Such paragraphs usually appear at the end of articles with a rigid
  outline structure" [WP:CONCLUSION]. The reader has read the body; a restatement costs time and adds no fact.
- Fix: Delete it. If a closing section has a real finding, name the heading after its subject.
- A one-paragraph overview at the top of a long design doc is fine when it states the decision. Google's design
  doc guide says the design section "should start with an overview and then go into details" [Google design].
- Heading names the checker looks for: Overview, Introduction, Summary, Conclusion, the takeaways heading, Final thoughts.

### summary-sandwich: the same answer stated three times *(FAIL at two restating sections)*
- Bad: "## TL;DR ... ## Summary ... ## Conclusion" over the same three facts
- Why: Microsoft: "Lead with what's most important" and "Prune every excess word" [MS tips]. Three copies of the
  same facts triple the reading and leave the reader to check whether they differ.
- Fix: Keep one statement of the answer, at the top.

### rule-separators: horizontal rules between every section *(WARN at more than 3)*
- Bad: "## Goals\n...\n---\n## Design\n...\n---\n## Risks"
- Why: Wikipedia lists "using `---` or `----` to denote section dividers" under markup irregularities of AI text
  [WP:AIMARKUP]. Headings already separate sections.
- Fix: Delete the rules.

### callout-overuse: Note, Important and Warning boxes everywhere *(WARN at more than 3)*
- Bad: "> **Note:** ...\n> **Important:** ...\n> **Warning:** ...\n> **Tip:** ..."
- Why: Google: "Don't use too many notices" and "When you use multiple notices on a page, they begin to lose
  their visual distinctiveness" [Google notices]. GitHub's own docs: "limit them to one or two per article to
  prevent overloading the reader" [GitHub alerts].
- Fix: Put each caveat in the sentence it qualifies. Keep a callout for the one thing that loses data or money.

### structure-first: opening with the document's structure instead of its answer *(WARN)*
- Bad: "This document describes the problem, then outlines three options, and finally presents a recommendation."
- Why: Microsoft: "Get to the point fast. Lead with what's most important" [MS tips]. The headings already show
  the structure.
- Fix: "Move the job queue to Postgres. It removes the Redis server we run only for queues and holds 50 jobs a
  second, five times today's peak."

## Content

### session-reference: references to the session *(manual)*
- Bad: "As agreed earlier, the second approach (see the table above in our discussion) is the one we keep."
- Why: The reader was not in the session. Anything they have not been shown (earlier turns, unpublished drafts,
  internal file names) is a dead reference. Microsoft: "Give customers just enough information to make decisions
  confidently" [MS tips].
- Fix: "We keep the approach that copies each record to two sites before confirming a write."

### invented-vocabulary: coined words *(manual)*
- Bad: "Each pod runs a sidecar beacon; beacons roll up through the spine."
- Why: Orwell's rule 5: "Never use a foreign phrase, a scientific word, or a jargon word if you can think of an
  everyday English equivalent" [Orwell]. A coined word cannot be looked up.
- Fix: "Each group of servers runs a small status program. The status programs report to two central servers."

### over-abstraction: so general that nothing can be checked *(manual)*
- Bad: "The storage card handles persistence concerns."
- Why: The opposite failure to jargon. The reader cannot find, buy or test "the storage card".
- Fix: "A 2 TB NVMe drive in each server (`/dev/nvme0n1`) holds the database."

### meta-section: sections about the document *(manual)*
- Bad: "## How to read this document" or "## Cautions for the briefer" or "## Evidence vs inference"
- Why: Microsoft: "Prune every excess word" [MS tips]. A section about the document delays the content.
- Fix: Remove it. Put a real caution in the sentence it applies to.

### incident-history: past incidents and limitation lists *(manual)*
- Bad: "In August about half of invited users never got a working credential."
- Why: Incident history ages, invites scrutiny and distracts from what the reader needs to act on.
- Fix: Describe how it works now, with its status. A past defect that left a rule is stated as the rule.

### research-narration: how the writer looked *(manual)*
- Bad: "This was characterized no further than the public record supports; we could not find..."
- Why: The reader wants the finding. Microsoft: "Give customers just enough information to make decisions
  confidently" [MS tips].
- Fix: State a limit only when it bounds a claim the document makes.

### notes-to-requester: notes inside the deliverable *(manual)*
- Bad: A "Before posting:" checklist at the top of a draft meant to be pasted.
- Why: A file made to be sent gets sent as it is, notes included.
- Fix: The file holds only the text to send. Notes go in the chat reply.

### wall-of-text-cell: a paragraph inside a table cell *(manual)*
- Bad: a table cell holding four clauses joined by semicolons
- Why: Google: "Use tables only to present two-dimensional data" [Google tables]. A paragraph in a cell cannot be
  scanned across the row.
- Fix: One short phrase per cell. Move the explanation to a sentence under the table.

### length-past-time: longer than the reader's time *(manual)*
- Bad: a two-page status brief with a timeline, a risk matrix and a restated blocker
- Why: Microsoft: "Shorter is always better" [MS tips].
- Fix: One page: a headline that states the result, two short paragraphs that each end with the ask.

### sales-voice: reassurance and pitch *(manual)*
- Bad: "Start without a meeting!", "You told us what you need to do your job."
- Why: Google tells writers to avoid "Exclamation marks" in documentation [Google tone].
- Fix: Memo register: what the thing is, where it is, what is asked.

### activity-statistics: counts of activity instead of meaning *(manual)*
- Bad: "412 commits across 9 repositories this week", with a bar chart of commit counts
- Why: A count of work done does not tell the reader what changed for them.
- Fix: "Three changes affect you: ..." then a table of who should read what and why.

### invented-dates: dates and plans nobody set *(manual)*
- Bad: "Phase 2 completes by March."
- Why: A reader plans around a date. A date the owner did not set misleads them.
- Fix: A date appears only when the owner set it. Otherwise: "designed, not built".

### blurred-status: status words that hide the state *(manual)*
- Bad: "The feature is in place." (written, merged, deployed or verified?)
- Why: Each state implies a different next step for the reader.
- Fix: Use one word that names the state: designed, built, merged, deployed, verified.

### heading-echo: the first sentence repeats the heading *(manual)*
- Bad: "## Backups\n\nThis section describes backups. Backups are important."
- Why: Google: "Make sure headings are followed by content" [Google headings]. An echo is not content.
- Fix: "## Backups\n\nEach database is copied to a second site every hour."

## Sources

- [Google format]: Google developer documentation style guide, Text formatting summary.
  https://developers.google.com/style/text-formatting
- [Google headings]: Google style guide, Headings and titles. https://developers.google.com/style/headings
- [Google tables]: Google style guide, Tables. https://developers.google.com/style/tables
- [Google notices]: Google style guide, Notes, cautions, warnings, and other notices.
  https://developers.google.com/style/notices
- [Google tone]: Google style guide, Voice and tone. https://developers.google.com/style/tone
- [Google design]: Malte Ubl, "Design Docs at Google". https://www.industrialempathy.com/posts/design-docs-at-google/
- [MS lists]: Microsoft Writing Style Guide, Lists. https://learn.microsoft.com/en-us/style-guide/scannable-content/lists
- [MS tips]: Microsoft Writing Style Guide, Top 10 tips for style and voice.
  https://learn.microsoft.com/en-us/style-guide/top-10-tips-style-voice
- [GitHub alerts]: GitHub Docs, Basic writing and formatting syntax, Alerts.
  https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax
- [WP:AISTYLE], [WP:AIMARKUP], [WP:CONCLUSION]: Wikipedia, "Signs of AI writing", the WikiProject AI Cleanup list of what editors clean up, sections Style, Markup
  irregularities and the summary paragraph. https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing
- [Orwell]: "Politics and the English Language", rule 5; see `standards.md`.
