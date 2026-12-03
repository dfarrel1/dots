# What Hacker News commenters complain about in shoddy AI-written text

Collected 2026-12-03 from Hacker News. Reddit refused the requests: old.reddit.com redirects every JSON search to a login page, and www.reddit.com returns HTTP 403. No Reddit data is included.

## Method

| Step | Count |
|---|---|
| Comment hits fetched from the Hacker News Algolia API (59 queries, `search` and `search_by_date`) | 43,196 |
| Comments fetched by walking 60 threads where commenters accused a post of being AI-written (`/api/v1/items/<story_id>`) | 29,809 |
| Total hits | 73,005 |
| Unique comments after de-duplication | 59,944 |
| Kept: comments that complain about AI-written text (a named problem, a shorthand label, or a coded jab) | 3,140 |
| Classified: kept comments that name at least one specific problem | 2,312 |
| Kept comments that use a coded or sarcastic form | 1,070 |
| Coded comments that name no specific problem (`Thanks ChatGPT` and similar) | 828 |

Comment dates run from 2009 to 2026-12-03; most are from 2025 and 2026. Each endpoint returned at most 500 hits per query for the first 30 queries and 300 for the second 29.

Queries, first set (500 hits per endpoint unless shown): `ChatGPT wrote`; `AI slop`; `LLM-speak` (196); `delve`; `sounds like GPT`; `em dash`; `em dashes`; `written by AI`; `AI-generated PR`; `AI changelog` (255); `reads like ChatGPT`; `LLM generated`; `GPT-isms` (302); `AI writing tells`; `AI generated comment`; `obviously AI`; `Claude wrote`; `AI generated README`; `it's not X it's Y`; `written by an LLM`; `LLM writing`; `chatgpt style`; `AI tells`; `smells like AI`; `ChatGPT-isms` (42); `LLM tells`; `AI generated text`; `AI-written`; `written with ChatGPT`; `LLM slop`.

Queries, second set (300 per endpoint unless shown): `hello Claude`; `thanks ChatGPT`; `thanks Claude`; `nice try GPT`; `nice try ChatGPT`; `ok Opus`; `sure, Gemini`; `hi Mr. GPT` (45); `ignore previous instructions`; `ignore all previous instructions`; `Great question!`; `Certainly!`; `I hope this helps`; `As an AI language model`; `let's unpack`; `in today's fast-paced world` (130); `tapestry`; `a testament to`; `slop`; `GPT-ass`; `LinkedIn voice`; `corporate AI voice` (156); `reads like a prompt`; `em dash gives it away` (22); `clearly generated`; `did an LLM write this`; `the bullet points`; `you're absolutely right`; `this comment was written by`.

Filtering ran in two passes. A comment was kept when it mentions AI or a model by name and uses a complaint cue (`tell`, `giveaway`, `reads like`, `smells like`, `written by`, `slop`, `-isms`, `-speak`), or when it uses one of the coded forms listed below. A theme was counted when its keywords sit within 150 to 250 characters of both an AI term and a complaint cue. Single overused words (`delve`, `genuinely`, `utilize`) counted only when quoted or listed (`words like`, `phrases such as`). Job-listing threads were dropped. Each theme was then checked by reading 7 to 10 random matches; the precision column gives the share that were real complaints about that theme, and the estimate column is count times precision.

## Themes

The coded column counts keyword matches that came in a sarcastic or coded comment (mock-quoting, addressing the writer as the model, a prompt-injection joke, or a shorthand label).

| Theme | Keyword matches | Coded | Precision (sample) | Estimated complaints |
|---|---|---|---|---|
| Em dashes | 412 | 40 | 8/10 | 330 |
| Padding, walls of text, verbosity | 313 | 24 | 7/10 | 220 |
| Contrast framing (`it's not X, it's Y`) | 201 | 16 | 8/10 | 160 |
| Bullet lists, bold, headers, section structure | 251 | 17 | 7/10 | 175 |
| Generic, vague, bland content | 310 | 15 | 3/10 | 95 |
| Sycophancy (`great question`, `you're absolutely right`) | 122 | 67 | 5/8 | 75 |
| Overused phrases (`delve`, `tapestry`, `testament`, `robust`) | 116 | 11 | 5/8 | 70 |
| Confident wrong facts, hallucinated details | 139 | 4 | 4/10 | 55 |
| Overly formal or marketing register (`in today's fast-paced world`, `furthermore`) | 78 | 15 | 5/8 | 50 |
| Emoji in headings and lists | 68 | 2 | 6/8 | 50 |
| Claude-era tics (`load-bearing`, `smoking gun`, `quietly`, `genuinely`) | 62 | 10 | 8/10 | 50 |
| `As an AI language model` disclaimers | 67 | 37 | 5/8 | 40 |
| Staccato fragments and punchy one-liners | 41 | 8 | 6/7 | 35 |
| Sincerity and emphasis words (`honestly`, `importantly`, `worth noting`) | 118 | 10 | 2/8 | 30 |
| Fake enthusiasm, exclamation, upbeat sales tone | 86 | 10 | 3/8 | 30 |
| Forced metaphors and analogies | 72 | 2 | 3/8 | 25 |
| Rule of three | 20 | 2 | 7/7 | 20 |
| Uniform, formulaic structure | 37 | 1 | 4/7 | 20 |
| Restating summaries (`in conclusion`) | 63 | 6 | 2/8 | 15 |
| Hedging | 33 | 1 | 3/7 | 15 |
| Wind-ups and suspense pivots (`here's the kicker`, `let that sink in`, `the part nobody talks about`) | 26 | 10 | 7/13 | 15 |
| Colon-heavy titles and subtitles | 35 | 4 | 2/7 | 10 |
| Closing offers (`would you like me to`) | 22 | 5 | 3/7 | 10 |
| Code comments written to the session user | 15 | 1 | 5/7 | 10 |
| Rhetorical-question intros | 34 | 3 | 1/7 | 5 |
| False balance (`on the other hand`) | 58 | 2 | 1/8 | 5 |
| Curly or smart quotes | 4 | 1 | read all | 3 |
| Title-case headings | 8 | 0 | read all | 2 |
| `I hope this email finds you well` | 1 | 0 | read all | 1 |

Where the complaint landed: 126 kept comments name a README, pull request, commit message, changelog or issue as the AI-written text.

## Coded and sarcastic forms

| Form | Comments | Precision (sample) | What it looks like |
|---|---|---|---|
| Shorthand labels: `LLM-speak`, `GPT-isms`, `Claude-isms`, `AI-isms`, `AI voice`, `LLM voice`, `sloppers` | 525 | about 9/10 | `full of LLM-isms`, `the Claude voice is all over that article` |
| Addressing the writer as the model | 208 | 10/12 | a whole reply that reads `Thanks ChatGPT` or `Nice try, ChatGPT.` |
| Prompt-injection jokes | 196 | 9/12 | a reply telling the poster to disregard earlier instructions and write a poem, a limerick or a recipe |
| Mock-quoting the phrase back | 112 | 3/6 | quoting `you're absolutely right!` or `As an AI language model...` as a jab |
| Poem or recipe requests | 50 | 3/6 | asking the suspected bot for a recipe for blueberry muffins or chocolate cake |
| One-word verdicts | 15 | 3/6 | a reply that is only `slop` or `claude` |

Most labels in the first row: llm-speak 155, ai voice 49, llm-isms and llmisms 83, gptisms and gpt-isms 46, ai-isms 26, claude-isms and claudeisms 31, sloppers 17. The most quoted phrases inside complaints were `it's not X, it's Y` in its spellings (about 110), `you're absolutely right` (34), `delve` (23), `as an AI language model` (21), `genuinely` (10) and `load-bearing` (14).

Parody is its own coded form: a reply written in the suspected model's voice. One reply to a post thanks Claude and strings the tics together:

> "Thanks Claude, the analysis looks to be load-bearing, and dare I say the gun may be smoking. This sharpens the framing considerably." ([thread](https://news.ycombinator.com/item?id=49313711))

## Excerpts by theme

Thread links point to the story the comment was posted under.

### Em dashes
> "It's the biggest tell for AI writing, especially as people get more self-conscious about overusing em dashes." ([thread](https://news.ycombinator.com/item?id=45476347))
> "I've always loved em dashes...very sad they're a hallmark of LLM slop now. That and trios in arguments." ([thread](https://news.ycombinator.com/item?id=48789428))
> A quick "slop or not?" test: look for em dashes in source code, where they never make sense. ([thread](https://news.ycombinator.com/item?id=49223965))

### Padding, walls of text
> "This has the most obvious AI slop tell of all, in my opinion... SO MUCH TEXT." ([thread](https://news.ycombinator.com/item?id=49867038))
> Whining comments like "obviously AI - didn't read!" and "awful bloated LLM style". ([thread](https://news.ycombinator.com/item?id=50685061))

### Contrast framing
> "\"It's not X, it's Y\" hot take AI slop." ([thread](https://news.ycombinator.com/item?id=49312845))
> "Ironically, this article reeks of AI-generated phrases. Lot's of 'It's not X, it's Y'." ([thread](https://news.ycombinator.com/item?id=47647788))
> "'It isn't only X, Y too' doesn't trigger my AI-sense nearly as much as 'It's not just X, it's Y'." ([thread](https://news.ycombinator.com/item?id=47228639))

### Bullet lists, bold, headers
> "This website is obviously AI generated down to the 'Number Noun, Number Noun' section headers." ([thread](https://news.ycombinator.com/item?id=49137904))
> "Subheading and dot point spam, low density writing." ([thread](https://news.ycombinator.com/item?id=49226536))
> Hallmarks of ChatGPT: "confident tone and orderly structure, down to using bullet points and ordered lists." ([thread](https://news.ycombinator.com/item?id=36019580))

### Generic, vague, bland
> "I would rather see some awkward phrasing than bland LLM slop!" ([thread](https://news.ycombinator.com/item?id=49491791))
> "I'd much rather see badly written text that someone invested time into instead of perfectly written and infinitely soulless AI slop." ([thread](https://news.ycombinator.com/item?id=49199346))

### Sycophancy
> "All the time chatGPT is like 'Great question!'" ([thread](https://news.ycombinator.com/item?id=47008560))
> "A classic 'You're absolutely right! The package name I referenced does not exist!'" ([thread](https://news.ycombinator.com/item?id=50355767))
> Reading "you're absolutely right..." makes one commenter want to laugh and destroy the computer at once. ([thread](https://news.ycombinator.com/item?id=47300329))

### Overused phrases
> "GPT leaves vocabulary fingerprints... 'let's dive in', 'in today's fast-paced world', delve, tapestry, robust, leverage." ([thread](https://news.ycombinator.com/item?id=48796026))
> "People latch onto the word 'delve' or an em-dash or the idiom of 'it's not X it's Y' as being proof." ([thread](https://news.ycombinator.com/item?id=48481947))

### Confident wrong facts
> "The comment above contains hallucinations (Like the $50 billion number) and a lot of AI tells." ([thread](https://news.ycombinator.com/item?id=48182516))
> "The characteristic shape of slop: plausible sounding technical jargon, combined with zero actual understanding." ([thread](https://news.ycombinator.com/item?id=50171936))
> "I don't think this is accurate and smells like an LLM hallucination to me." ([thread](https://news.ycombinator.com/item?id=49361279))

### Overly formal or marketing register
> "I hate LLM-generated writing, because it reads like corporate-speak. There's no voice there." ([thread](https://news.ycombinator.com/item?id=49048584))
> "The same tired phrasing, 'In the <everchanging|fast-paced|dynamic> world of <topic>'... 'In today's digital age...'" ([thread](https://news.ycombinator.com/item?id=39803504))

### Emoji
> "Hard to imagine a real human picking emojis to match feature description for a long list." ([thread](https://news.ycombinator.com/item?id=50042219))
> "Has llm vibes, emojis on headers, llm speak." ([thread](https://news.ycombinator.com/item?id=47380295))
> Documents "that are clearly chatgpt generated, tables and emojis included." ([thread](https://news.ycombinator.com/item?id=46366285))

### Claude-era tics
> "I think 'load-bearing' and 'surface' is what gives it away." ([thread](https://news.ycombinator.com/item?id=49645547))
> "I've noticed 'in service of' take off similar to 'load-bearing' with LLMs." ([thread](https://news.ycombinator.com/item?id=48921077))
> "To borrow a Claude-ism, this is 'load-bearing'." ([thread](https://news.ycombinator.com/item?id=49525378))

### `As an AI language model`
> The phrase "as an AI language model, I..." found in published papers. ([thread](https://news.ycombinator.com/item?id=37790515))
> "'As an AI language model' is a signature from ChatGPT." ([thread](https://news.ycombinator.com/item?id=40436077))

### Staccato fragments
> "AI writing tells, like staccato sentences, parallelism ('Same browser. Same threat model. Same problem.')" ([thread](https://news.ycombinator.com/item?id=47308394))
> "Brief, punchy sentences separated by periods or question marks, which is the classic ChatGPT" pattern. ([thread](https://news.ycombinator.com/item?id=44770250))
> "The overuse of sentence fragments, very short sentences." ([thread](https://news.ycombinator.com/item?id=50416363))

### Sincerity and emphasis words
> "Contrary to the amount of times 'But honestly' or 'genuinely' is mentioned, nothing about having your LLM speak for you feels honest." ([thread](https://news.ycombinator.com/item?id=48837877))

### Fake enthusiasm
> "The samey overly casual, upbeat, Californian sales assistant manner." ([thread](https://news.ycombinator.com/item?id=49007247))

### Forced metaphors
> "Obviously AI-generated prose full of LLM-isms and broken metaphors and similes." ([thread](https://news.ycombinator.com/item?id=48613631))
> "Lots of weird metaphors, lots of sets of three bullet points, lots of 'it's not x, it's y'." ([thread](https://news.ycombinator.com/item?id=46646939))

### Rule of three
> "When people ask 'What are the AI tells that you notice?' the 'rule of three' comes to mind immediately." ([thread](https://news.ycombinator.com/item?id=48560230))
> "Triads (three items, three clauses, three sentences)." ([thread](https://news.ycombinator.com/item?id=48796026))
> "Perfect grammar, rule of three, bad metaphors, vapidity." ([thread](https://news.ycombinator.com/item?id=46646939))

### Uniform, formulaic structure
> "Nothing but bullet points and 'clever' headlines, in a weirdly formulaic way." ([thread](https://news.ycombinator.com/item?id=45528347))
> "It does have some of those cookie cutter AI tells." ([thread](https://news.ycombinator.com/item?id=48629213))

### Restating summaries
> An article that "reads like a parody of ChatGPT hype" and opens its last paragraph with "In conclusion". ([thread](https://news.ycombinator.com/item?id=35518192))

### Hedging
> ChatGPT "tends to hedge sentences by adding in words like 'potentially' and 'maybe'." ([thread](https://news.ycombinator.com/item?id=35467504))

### Wind-ups and suspense pivots
> "Phrases like 'here's the kicker' and 'let that sink in' are wasted words." ([thread](https://news.ycombinator.com/item?id=47163985))
> "'Here's the part nobody talks about' This feels like such an obvious LLM tell." ([thread](https://news.ycombinator.com/item?id=46520456))
> "This is in no way a 'deep dive', and instead reads like some kind of chatgpt blog-spam." ([thread](https://news.ycombinator.com/item?id=40925052))

### Colon-heavy titles
> "Some people consider this style of colon use an LLM-ism." ([thread](https://news.ycombinator.com/item?id=47281593))
> "These subtitle summaries smell like AI." ([thread](https://news.ycombinator.com/item?id=44652374))

### Closing offers
> A strong tell is when they forget to remove "Do you want me to change anything" at the end. ([thread](https://news.ycombinator.com/item?id=49336573))
> A post "ended with a ChatGPT style question like, 'Would you like me to explain X in more detail?'" ([thread](https://news.ycombinator.com/item?id=43715768))

### Code comments written to the session user
> "It is writing comments as if the audience is you, the user in the session." ([thread](https://news.ycombinator.com/item?id=49336573))
> "AI generated code comments follow an inverted-wadsworth-constant: Only the first 30% is useful." ([thread](https://news.ycombinator.com/item?id=47586778))

### Rhetorical-question intros
> A README "very much in the style of ChatGPT. It loves to overuse rhetorical questions." ([thread](https://news.ycombinator.com/item?id=44456389))

### Title-case headings
> "ChatGPT's distinctive formatting style of bulleted list with Capitalized Colon-Delimited Headers." ([thread](https://news.ycombinator.com/item?id=46426131))

### Email opener
> Nobody reads salutations like "i hope this finds you well", which ChatGPT puts in the first paragraph. ([thread](https://news.ycombinator.com/item?id=42864854))

### False balance
No sampled match was a clear complaint; the keyword `on the other hand` mostly came from commenters' own arguments.
