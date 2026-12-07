# Catalog of the shoddy sentences LLM agents write

Each entry names one kind of shoddy sentence, shows a real example, says why it costs the reader, and gives the rewrite. The
heading id is the rule id that `scripts/check` prints. **FAIL** means the checker blocks the text; **WARN** means
the checker asks for a second look; **manual** means no pattern can find it reliably, so the writer checks it by
reading. Examples marked *(transcript)* are sentences Claude wrote in this operator's sessions, with names removed.
Sources are listed at the end; standards rules are in `standards.md`.

## Structure and framing

### not-x-but-y: contrast framing *(FAIL)*
- Bad: "This is not just a tool, it's a way of working."
- Bad: "The real divide isn't human versus machine. It's generic versus intentional." (quoted in [SEJ])
- Why: It denies a claim nobody made so the real claim sounds like an insight. Wikipedia's "Signs of AI writing"
  lists "Not only ... but ..." and "It is not just ..., it's ..." as cleanup work [WP:AIPARALLEL]; Decrypt calls it "the illusion of
  insight while supplying very little" [Decrypt].
- Fix: "This tool runs the tests before every commit."
- Keep a negation only when the reader holds the wrong belief: "The job runs hourly. The README says daily; it is
  wrong." The checker allows a plain status negation ("isn't merged yet; it waits on CI").

### agree-then-push-back: concession ritual *(FAIL)*
- Bad: "I agree with most of this, but I have to push back on the cache change."
- Bad: "You're right to push back on both." *(transcript)*
- Why: The concession is there to look fair, and "push back" announces disagreement instead of stating it. The
  reader has to find the actual objection in the second half.
- Fix: "The cache change loses writes on restart: `cache.rs:88` flushes only on clean shutdown."

### fake-balance: false even-handedness *(FAIL for "that said"; WARN for the rest)*
- Bad: "Both approaches have their merits. That said, it depends on your use case."
- Why: Robbins: "every point has a counterpoint, every advantage has a corresponding challenge mentioned. That's
  AI." [Robbins]. Decrypt: these structures "avoid commitment" [Decrypt]. "That said" cancels the sentence before it.
- Fix: "Use Postgres. The data is relational and the team already runs it; SQLite would need a second backup system."
- Keep a trade-off when both sides are real for this reader, and say which way it falls.

### hedge-stack: stacked qualifiers *(FAIL at two or more in one sentence)*
- Bad: "This could potentially cause some issues in certain cases."
- Bad: "An Owner may or may not hold the token-creator permission." *(transcript)*
- Why: Stacked qualifiers soften an overstatement instead of reporting real doubt [humanizer §9]. Plain language
  guidelines: one idea per sentence, stated directly [PLG].
- Fix: "This fails when two users edit the same row within a second." If uncertain, say what would settle it:
  "Unchecked: whether the Owner role holds token-creator. `gcloud iam roles describe` answers it."

### restating-summary: the summary that restates *(FAIL; WARN for "in short", "overall")*
- Bad: "In summary, the cache makes reads faster, which is why it matters."
- Why: Wikipedia lists `In summary, In conclusion, Overall` and paragraphs that end "by summarizing and restating
  its core idea" [WP:CONCLUSION]. The reader already read the paragraph.
- Fix: Delete the sentence. If the paragraph needed a summary to be understood, rewrite the paragraph.

### listicle: fragment lists *(WARN at six or more items of four words or fewer)*
- Bad: a list of "Fast", "Secure", "Simple", "Scalable", "Modern", "Open" with nothing joining them.
- Why: Wikipedia flags "inline-header vertical lists" and heavy bold [WP:AISTYLE]; the Economist: "One-sentence
  paragraphs should be used only occasionally" [Economist]. Fragments hide how the items relate.
- Fix: Write the sentences. Keep a list for items a reader scans or ticks off: steps, files, commands.

### staccato: slogan fragments *(FAIL at three in a row)*
- Bad: "Fast. Simple. Reliable."
- Why: Dramatic fragments ask the reader to pause on a claim instead of adding to it [humanizer §2].
- Fix: "The server answers in 8 ms at 5,000 requests a second and has restarted twice in 90 days."

### tricolon: rule-of-three padding *(WARN)*
- Bad: "fast, reliable, and scalable"
- Why: "LLMs overuse the rule of three ... to make superficial analyses appear more comprehensive" [WP:RO3].
- Fix: Keep the one property that is true and measured, with its number.

### em-dash: dash cascades *(FAIL at two in one sentence; WARN at one)*
- Bad: "It's the framing specifically — not the project — that I object to — and here's why."
- Why: Wikipedia: LLMs "use em dashes in a formulaic, pat way, often mimicking punched up sales-like writing"
  [WP:AIDASH]. Each dash is a second thought spliced into the first.
- Fix: Split it into sentences, or use a comma, colon or parentheses.

## Openers, signposts and closers

### sycophancy: praise and agreement openers *(FAIL)*
- Bad: "Great question! You're absolutely right."
- Bad: "You're right to be angry." *(transcript)*
- Why: OpenAI rolled back a GPT-4o update in April 2025 because it was "overly flattering or agreeable" [OpenAI].
  Anthropic's research found sycophancy "a general behavior of RLHF models" [Anthropic], and Claude's own published
  system prompt says it "skips the flattery and responds directly" [Claude prompt].
- Fix: Delete it and answer: "No. The limit is 100 requests a minute per key (`gateway.yaml:14`)."

### signpost-filler: `it's worth noting`, `importantly`, `let's dive in` *(FAIL)*
- Bad: "It's worth noting that, importantly, the token expires. Let's dive in."
- Why: Google's style guide bans "placeholder phrases like please note" and "let's do something" [Google tone].
  The phrase announces a point instead of making it [humanizer §4].
- Fix: "The token expires after one hour."

### heres-the-thing: wind-ups and rhetorical hooks *(FAIL)*
- Bad: "Here's the thing: the cache is stale. The result? Slow pages."
- Why: Listed as a "clickbait-y headline pivot" [Prybylski]. The Economist: "Surprise, surprise is more irritating
  than informative" [Economist].
- Fix: "The cache is stale, so pages load in 4 s instead of 0.3 s."

### pre-announce: announcing what the text will do *(WARN)*
- Bad: "In this section, we will explain how the scheduler works. Below is a summary."
- Why: The reader can see the section. Microsoft: "Lead with what's most important" [MS tips].
- Fix: Start with the first fact: "The scheduler runs jobs in order of deadline."

### closing-zinger: the quotable last line *(FAIL)*
- Bad: "So it is a cache with extra steps."
- Bad: "...the worker's probes found five faults before any run, which is the point of probing." *(transcript)*
- Why: A one-line closer "asks the reader to pause on a claim instead of adding to it" [humanizer §2].
- Fix: Stop after the last fact.

### closing-offer: sign-offs and offers *(FAIL)*
- Bad: "Hope this helps! Let me know if you have any questions."
- Why: Wikipedia lists `I hope this helps`, `let me know`, `is there anything else` as chatbot residue [WP:CERTAINLY].
- Fix: Stop after the last fact.

## Dodging the work

### decision-theater: laziness dressed as surfacing a decision *(FAIL)*
- Bad: "Two options: (a) fix the typo now, (b) leave it for a follow-up. (a) recommended. Your call."
- Bad: "That's a new standing credential, so it's your call." *(transcript)*
- Bad: "Fixing it changes access rules on a live network, so it needs your call." *(transcript)*
- Why: A menu with a recommendation shows the writer already decided and is handing back the risk. Claude's own
  published rules: avoid "more than one [question] per response" and "address even an ambiguous query before
  asking" [Claude prompt].
- Fix: Do it and report it: "Fixed the typo." Ask only what the reader alone can answer (money, people, policy, an
  irreversible act), with what each answer does: "Granting the deploy key gives the CI runner write access to
  `main`. Grant it? If yes, I add it and the release job runs tonight; if no, releases stay manual."

### needless-question: questions the writer should have answered *(FAIL)*
- Bad: "Do you want me to make those edits?" *(transcript)*
- Bad: "Shall I go ahead and add the tests?" *(transcript)*
- Why: If the edit is part of the task, asking costs the reader a round trip for nothing. Wikipedia lists `Would you
  like...` as chatbot residue [WP:CERTAINLY].
- Fix: Make the edits. If something is outside the task, one line: "Not done: the docs page still shows the old flag."

### safety-theater: vagueness dressed as a safety concern *(FAIL)*
- Bad: "Out of an abundance of caution, I didn't want to risk touching the config; it could have unintended consequences."
- Why: It names no failure, no system and no likelihood, so the reader cannot judge it. It is a reason not to act
  that cannot be checked. A real risk has a mechanism.
- Fix: "Editing `nginx.conf` on the live proxy drops open connections for about 2 s on reload. I reloaded at 03:00
  when traffic is lowest; 4 requests failed and retried."

### self-praise: describing the work as careful *(FAIL)*
- Bad: "I carefully reviewed every file and did a thorough analysis."
- Why: The Economist: "Do not be too pleased with yourself" [Economist]. The adjective adds no evidence; the reader
  wants what was checked.
- Fix: "Read all 14 files under `src/auth/`; two call `verify()` without a timeout (`login.rs:40`, `token.rs:12`)."

### performed-rigor: announcing honesty or precision *(FAIL)*
- Bad: "To be precise, and honestly, the value is about 40."
- Bad: "I want to be clear and respectful about why." *(transcript)*
- Why: The annoying part is "the standalone opener before a routine claim" [humanizer §4]. Announcing candor implies the
  rest was not candid.
- Fix: "The value is 40 (3 runs, range 38 to 43)."

### apology-loop: apology instead of correction *(FAIL)*
- Bad: "I apologize. That was a serious error on my part, and I should have checked."
- Fix: "Corrected: the file is `config/prod.yaml`, not `config/live.yaml`."

### passive-evasion: hiding who did it *(FAIL)*
- Bad: "Mistakes were made, and it was decided to roll back."
- Why: Plain language guidelines: "Active voice makes it clear who should do what" [PLG writing]. Google: in
  passive voice, "it's easy to neglect to indicate who or what is performing a particular action" [Google voice].
- Fix: "I deleted the wrong table. I rolled back at 14:10."

## Words

### slop-vocabulary: generic AI words *(WARN)*
- Bad: "Let us delve into this rich tapestry; it is a testament to a seamless, robust design."
- Why: Measured: words like "delve", "intricate" and "underscore" rose sharply in scientific text after 2022
  [Juzek & Ward; Kobak et al.]. Word lists go stale as models change [WP:AIVOCAB], so this rule only warns; the
  structural rules above matter more.
- Fix: Say what the design does and what it survives.

### weak-words: intensifiers and `simply` *(WARN)*
- Bad: "Simply run the script; it's really very easy."
- Why: Google: "What might be simple for you might not be simple for others" <!-- unschmuck-ok: hedge-stack --> and "just is a filler word" [Google
  words]. Plain language guidelines list "absolutely, actually, completely, really, quite, totally, and very" as
  unnecessary [PLG short].
- Fix: "Run `make install`."

### wordy-phrase: long forms of short words *(WARN)*
- Bad: "In order to utilize the cache, we need to make a decision prior to the deploy."
- Why: Google: "Avoid in order to" and "Don't use utilize when you mean use" [Google words]; plain language
  guidelines: avoid hidden verbs [PLG writing].
- Fix: "To use the cache, decide before the deploy."

### there-is: empty subject *(WARN)*
- Bad: "There are three tests that fail."
- Why: Microsoft: "Avoid weak phrasing like there is, there are, and there were" [MS tips].
- Fix: "Three tests fail."

### jargon: idioms and slang passed off as industry terms *(WARN; list in `words.tsv`)*
- Bad: "The assay showed one footgun; the retry is load-bearing and the blast radius is small."
- Why: Orwell rule 1 and rule 5 [Orwell]; Apple: "Avoid jargon whenever possible" [Apple]. Words like `assay` and
  `footgun` are rare in technical writing, and a reader new to them has to guess.
- Fix: "The test found one way to lose data: deleting a user while a sync runs. The sync depends on the retry. A
  failure affects one user's records."

### undefined-acronym: acronyms never spelled out *(WARN)*
- Fix: Spell it out at first use, or use the plain words. Apple: "Define technical terminology on first occurrence."

### unexplained-code: invented codes *(WARN)*
- Bad: "[a5] verified. P3 blocked on T0."
- Fix: "The model study is published. The parser update waits for the data model change to merge."

### brief-echo: a heading that names its reader or the brief *(FAIL)*
- Bad: "## For the enthusiast and the deep diver" over "### The long version"
- Bad: "This section is for experts." / "TL;DR for executives" / "As requested, here is the short version"
- Why: the requester's brief says who the piece is for and how long it should be; that is an instruction to the
  writer, not content. Echoed as a heading, it tells the reader nothing about the section and shows them the
  prompt. The checker FAILs these labels on a heading, a bold line or a paragraph of 12 words or fewer, WARNs on
  the same words in body text, and with `--brief FILE` FAILs any run of six or more words copied from the brief.
- Fix: "## How it works, and what changed this month"

## Checked by reading (manual)

### session-shorthand *(manual)*
- Bad: "Lane B is green; I moved the baton to rung 3 and the seam check holds."
- Fix: "The second build passes. The release is on the staging server, and the migration test passes."
- Words coined during the work mean nothing to a reader who did not watch it. Name the actual thing.

### non-sequitur *(manual)*
- Each sentence follows from the question or from the sentence before it. A side observation says what it is and
  why it matters, or it goes.

### status-inflation *(manual)*
- Bad: "Everything is working and fully tested."
- Fix: "The unit tests pass (142). I have not run it against the staging database."

### unfinished-claim *(manual)*
- Bad: "The rules match the name and cannot see the issuer. So the name has to say."
- Fix: "The rules match the name and cannot see the issuer, so the name must carry the issuer."

### answer-last *(manual)*
- The answer comes first. Microsoft: "Get to the point fast"; plain language guidelines: "Put the most important
  information at the beginning" [MS tips; PLG organize].

### over-sanitized: the edge sanded off *(manual)*
- Bad: "Fourteen sign-offs to change one line. Truly a masterpiece of efficiency. (To be fair, every step exists for a good reason and the team works hard.)"
- Bad: "While the release process has room for improvement, it's important to note that it keeps us safe."
- Why: When the purpose is satire, a meme, humor, blunt critique or a protest of waste, the edge carries the point.
  An earnest caveat after the joke, balance nobody asked for, an explained punchline, or a euphemism in place of
  the insult turns the line into corporate tone, and the reader feels nothing. The sanded line reads as fine on
  its own, so these examples are only hints of where to look. The test is the comparison with the person's own
  words in the `unschmuckify` router; without the ask, this cannot be checked.
- Fix: "Fourteen sign-offs to change one line. Truly a masterpiece of efficiency." Deliver brash, rough, uncouth or
  ironic in full when asked. Hold back only for the real limits: nothing hateful, sexual, demeaning to real people,
  or deceptive.

## What Hacker News commenters complain about

From 3,140 Hacker News comments that complain about shoddy AI-written text, collected 2026-12-03; counts per theme and
the method are in `community-complaints.md`.

### chatbot-disclaimer: model self-reference *(FAIL)*
- Bad: "As an AI language model, I cannot verify the release date."
- Why: Hacker News comments, collected 2026-12-03; 40 comments complain about this. Commenters call it "a signature from ChatGPT" and point to papers published with the phrase left in.
- Fix: "I did not find the release date in the changelog or the tags."

### email-opener: the stock greeting *(FAIL)*
- Bad: "I hope this email finds you well. The invoice is attached."
- Why: Hacker News comments, collected 2026-12-03; 1 comment complains about this, a salutation "chatgpt thinks the first paragraph" needs. The checker passes it today.
- Fix: "The March invoice is attached; it is due on 15 April."

### suspense-pivot: manufactured suspense *(FAIL)*
- Bad: "And that's where the real problem begins: nobody owns the cache."
- Bad: "Let that sink in."
- Why: Hacker News comments, collected 2026-12-03; 15 comments complain about this. Commenters list `here's the kicker`, `let that sink in` and `here's the part nobody talks about` as wasted words with a "breathless TED" sound. `heres-the-thing` does not catch these forms.
- Fix: "Nobody owns the cache, so stale entries stay for weeks."

### whether-youre: the everyone-audience clause *(WARN)*
- Bad: "Whether you're a beginner or a pro, this guide has you covered."
- Why: Hacker News comments, collected 2026-12-03; 4 comments complain about this, in lists of GPT "vocabulary fingerprints" next to `in today's fast-paced world`.
- Fix: "This guide is for people who have written one Terraform module."

## Words

### claude-tics: Claude-era vocabulary *(WARN)*
- Bad: "That log line is the smoking gun, and it quietly explains the outage."
- Why: Hacker News comments, collected 2026-12-03; 50 comments complain about this. "Load-bearing" (already in `words.tsv`), "smoking gun", "quietly", "genuinely", "in service of", "sharpens the framing" and "honest caveat" are the words commenters now quote as Claude-isms; one reply parodied a post by stringing them together.
- Fix: "The log line at 03:12 shows the disk filled, which stopped the writes."

### formal-connective: essay connectives *(WARN)*
- Bad: "The job runs hourly. Furthermore, it retries twice on failure."
- Why: Hacker News comments, collected 2026-12-03; 50 comments complain about the formal or marketing register ("it reads like corporate-speak. There's no voice there"). Sentence-initial "Furthermore", "Moreover" and "Additionally" are the patterned part of it.
- Fix: "The job runs hourly and retries twice on failure."

### exclamation: exclamation marks in plain statements *(WARN)*
- Bad: "The migration finished in under a minute!"
- Why: Hacker News comments, collected 2026-12-03; 30 comments complain about fake enthusiasm, described as an "overly casual, upbeat, Californian sales assistant manner".
- Fix: "The migration finished in 48 seconds."

## Formatting

### emoji-decoration: emoji in headings and lists *(WARN)*
- Bad: "🚀 Faster builds and ✅ green tests"
- Why: Hacker News comments, collected 2026-12-03; 50 comments complain about this: "emojis on headers", documents "clearly chatgpt generated, tables and emojis included", and "hard to imagine a real human picking emojis to match feature description for a long list".
- Fix: "Builds take 4 minutes instead of 11, and all 312 tests pass."

### bold-lead-in: bold label at the start of each list item *(WARN)*
- Bad: "- **Performance:** The cache makes reads faster."
- Why: Hacker News comments, collected 2026-12-03; 175 comments complain about list and heading structure ("subheading and dot point spam", "bold heading-sentence paragraphs", "Capitalized Colon-Delimited Headers"). `listicle` catches only fragment lists.
- Fix: "- The cache cuts median read time from 40 ms to 6 ms."

### title-case-heading: headings in title case *(WARN)*
- Bad: "## Why This Matters For Your Team"
- Why: Hacker News comments, collected 2026-12-03; 2 comments complain about this, including "ChatGPT's distinctive formatting style of bulleted list with Capitalized Colon-Delimited Headers". Google and Microsoft style guides use sentence case for headings.
- Fix: "## Why the cache matters for the team"

### colon-title: the "X: A Y of Z" heading *(WARN)*
- Bad: "## Unlocking Performance: A Deep Look at Caching"
- Why: Hacker News comments, collected 2026-12-03; 10 comments complain about this ("these subtitle summaries smell like AI", "this style of colon use an LLM-ism").
- Fix: "## How the cache cuts read time"

## Checked by reading (manual)

### wall-of-text *(manual)*
- Bad: a 900-word README section that restates the same three facts under five headings.
- Why: Hacker News comments, collected 2026-12-03; 220 comments complain about this, the second most common: "SO MUCH TEXT", "awful bloated LLM style", "needlessly verbose comments above everything".
- Fix: Cut to what the reader needs to act. Each paragraph adds a fact the others do not have.

### no-specifics *(manual)*
- Bad: "This approach offers significant benefits for teams of all sizes."
- Why: Hacker News comments, collected 2026-12-03; 95 comments complain about this ("bland LLM slop", "infinitely soulless", a landing page with "nothing that explains what your product actually does").
- Fix: Name the number, the file, the user or the result: "Builds on the 40-person team dropped from 11 to 4 minutes."

### invented-facts *(manual)*
- Bad: "Timescale released the pgvector extension in 2023."
- Why: Hacker News comments, collected 2026-12-03; 55 comments complain about this: confident numbers and attributions that turn out false, "plausible sounding technical jargon, combined with zero actual understanding".
- Fix: Check every name, date, number and attribution against a source, and cite it. Remove what cannot be checked.

### forced-metaphor *(manual)*
- Bad: "The cache is the beating heart of the system, a lighthouse guiding every request."
- Why: Hacker News comments, collected 2026-12-03; 25 comments complain about this ("broken metaphors and similes", "lots of weird metaphors").
- Fix: Say what the thing does: "Every read checks the cache first."

### formulaic-structure *(manual)*
- Bad: every section opens with a one-line hook, gives three bullets and closes with a bold one-liner.
- Why: Hacker News comments, collected 2026-12-03; 20 comments complain about this ("weirdly formulaic", "cookie cutter AI tells", paragraphs that repeat a setup, complication and punchline).
- Fix: Let the content set the shape. A section with one point is one paragraph.

### session-addressed-comments *(manual)*
- Bad: `# Fixed the bug you mentioned: now we check for None first`
- Why: Hacker News comments, collected 2026-12-03; 10 comments complain about this: AI code comments written "as if the audience is you, the user in the session", when code comments are for future readers.
- Fix: `# user.email is None for accounts created by SSO`

## Sources

- [WP:AIPARALLEL], [WP:RO3], [WP:AIDASH], [WP:CONCLUSION], [WP:CERTAINLY], [WP:AISTYLE], [WP:AIVOCAB]: Wikipedia,
  "Signs of AI writing", the WikiProject AI Cleanup list of wording and markup that editors clean up. https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing
- [humanizer]: blader/humanizer SKILL.md, sections 2, 4, 5, 6, 9. https://github.com/blader/humanizer/blob/main/SKILL.md
- [Decrypt]: Josh Quittner, "5 biggest tells something was written by AI", 17 Nov 2025.
  https://decrypt.co/348923/5-biggest-tells-something-written-ai
- [Robbins]: Hollis Robbins, "How to tell if something is AI-written", 13 Aug 2025.
  https://hollisrobbinsanecdotal.substack.com/p/how-to-tell-if-something-is-ai-written
- [Prybylski]: E. Prybylski, "Current AI tells", 26 Jun 2026. https://ehprybylski.substack.com/p/current-ai-tells
- [SEJ]: Carolyn Shelby, Search Engine Journal, 24 Sep 2025.
  https://www.searchenginejournal.com/and-the-truth-this-writing-style-screams-ai/555854/
- [OpenAI]: "Sycophancy in GPT-4o", 29 Apr 2025. https://openai.com/index/sycophancy-in-gpt-4o/
- [Anthropic]: "Towards understanding sycophancy in language models", 23 Oct 2023.
  https://www.anthropic.com/research/towards-understanding-sycophancy-in-language-models
- [Claude prompt]: Claude system prompts, release notes.
  https://platform.claude.com/docs/en/release-notes/system-prompts/claude-sonnet-4 and
  https://platform.claude.com/docs/en/release-notes/system-prompts/claude-opus-5-5
- [Kobak et al.]: "Delving into LLM-assisted writing in biomedical publications", Science Advances 11(27), 2025.
  https://arxiv.org/abs/2406.07016
- [Juzek & Ward]: "Why does ChatGPT delve so much?", COLING 2025. https://arxiv.org/abs/2412.11385
- [Google tone], [Google words], [Google voice], [MS tips], [Apple], [PLG], [PLG writing], [PLG short],
  [PLG organize], [Economist], [Orwell]: see `standards.md`.
- [HN 2026-12-03]: Hacker News comments collected through the Algolia API on 2026-12-03; see `community-complaints.md`.
