# Rules from the technical writing standards

Each rule is quoted from its source, followed by what it means for a draft and the `scripts/check` rule that
enforces it, where one exists. The quotes were taken from the pages listed on 2026-12-03.

## Google developer documentation style guide

| Rule | Source | Checker |
|---|---|---|
| "aim for a voice and tone that's conversational, friendly, and respectful without using slang or being overly colloquial or frivolous." | [Google tone](https://developers.google.com/style/tone) | jargon |
| Avoid "Placeholder phrases like please note and at this time", "Exclamation marks", and "Phrasing in terms of let's do something." | [Google tone](https://developers.google.com/style/tone) | signpost-filler |
| Avoid "phrases like simply, It's that simple, It's easy, or quickly in a procedure." | [Google tone](https://developers.google.com/style/tone) | weak-words |
| "Usually, just is a filler word that you can delete without affecting your meaning." "Avoid in order to; instead, use to." "Don't use utilize when you mean use." | [Google words](https://developers.google.com/style/word-list) | weak-words, wordy-phrase |
| "In general, use active voice." "In passive voice, it's easy to neglect to indicate who or what is performing a particular action." | [Google voice](https://developers.google.com/style/voice) | passive-evasion |
| "address the reader of your documents using the second person instead of the first person." | [Google person](https://developers.google.com/style/person) | manual |

## Microsoft Writing Style Guide

| Rule | Source | Checker |
|---|---|---|
| "Shorter is always better." | [MS tips](https://learn.microsoft.com/en-us/style-guide/top-10-tips-style-voice) | restating-summary, wordy-phrase |
| "Lead with what's most important. Front-load keywords for scanning." | [MS tips](https://learn.microsoft.com/en-us/style-guide/top-10-tips-style-voice) | pre-announce, answer-last |
| "Give customers just enough information to make decisions confidently. Prune every excess word." | [MS tips](https://learn.microsoft.com/en-us/style-guide/top-10-tips-style-voice) | signpost-filler |
| "Avoid weak phrasing like there is, there are, and there were." | [MS tips](https://learn.microsoft.com/en-us/style-guide/top-10-tips-style-voice) | there-is |
| "Use simple words with precise meanings, and remove words that don't add substance." | [MS words](https://learn.microsoft.com/en-us/style-guide/word-choice/use-simple-words-concise-sentences) | slop-vocabulary, weak-words |
| "Avoid please except in situations where the customer is asked to do something inconvenient." | [MS please](https://learn.microsoft.com/en-us/style-guide/a-z-word-list-term-collections/p/please) | manual |

## Apple Style Guide (June 2026 edition)

Source: [Apple Style Guide PDF](https://help.apple.com/pdf/applestyleguide/en_US/apple-style-guide.pdf).

| Rule | Checker |
|---|---|
| jargon: "Avoid jargon whenever possible. Define technical terminology on first occurrence." | jargon, undefined-acronym |
| passive voice: "Avoid when possible and use active voice." | passive-evasion |
| we: "Don't use first person; rewrite in terms of the reader or the product." | manual |
| exclamation points: "Avoid in documentation." | sycophancy (openers) |
| humor: "Humor usually works best in examples, where it's less likely to distract the reader." | closing-zinger |

## US Federal Plain Language Guidelines

| Rule | Source | Checker |
|---|---|---|
| "Active voice makes it clear who should do what." | [PLG writing](https://digital.gov/guides/plain-language/writing) | passive-evasion |
| "Use the strongest, most direct form of the verb possible." Avoid hidden verbs. | [PLG writing](https://digital.gov/guides/plain-language/writing) | wordy-phrase |
| "Express only one idea in each sentence." | [PLG short sentences](https://digital.gov/guides/plain-language/writing/clear-short) | em-dash, hedge-stack |
| "Consider whether you need every word." Modifiers "like absolutely, actually, completely, really, quite, totally, and very ... are not necessary." | [PLG short](https://digital.gov/guides/plain-language/principles/short-simple) | weak-words |
| "Start by stating your purpose and the bottom line ... Put the most important information at the beginning." | [PLG organize](https://digital.gov/guides/plain-language/principles/organize) | answer-last |
| "The word "must" is the clearest way to convey to your audience that they have to do something." | [PLG must (2011, archived)](https://web.archive.org/web/20230127153907/https://www.plainlanguage.gov/guidelines/conversational/use-must-to-indicate-requirements/) | manual |

## The Economist Style Guide

Source: the guide's introduction, [archived 31 Dec 2014](https://web.archive.org/web/20141231171907/http://www.economist.com/styleguide/introduction).

| Rule | Checker |
|---|---|
| "Do not be stuffy." "strip them away in favour of plain words." | wordy-phrase, slop-vocabulary |
| "Do not be hectoring or arrogant." "When you express opinions, do not simply make assertions." | agree-then-push-back |
| "Do not be too pleased with yourself." "Don't boast of your own cleverness." | self-praise, closing-zinger |
| "Do not be too chatty." "Surprise, surprise is more irritating than informative." | heres-the-thing |
| "If too many sentences begin Compare, Consider, Expect, Imagine, Look at, Note ... readers will think they are reading a textbook." | signpost-filler |
| "One-sentence paragraphs should be used only occasionally." | listicle, staccato |

## George Orwell, "Politics and the English Language" (1946)

Source: [The Orwell Foundation](https://www.orwellfoundation.com/the-orwell-foundation/orwell/essays-and-other-works/politics-and-the-english-language/). The Economist's introduction quotes the same six rules.

| Rule | Checker |
|---|---|
| 1. "Never use a metaphor, simile or other figure of speech which you are used to seeing in print." | jargon |
| 2. "Never use a long word where a short one will do." | wordy-phrase, slop-vocabulary |
| 3. "If it is possible to cut a word out, always cut it out." | weak-words, signpost-filler |
| 4. "Never use the passive where you can use the active." | passive-evasion |
| 5. "Never use a foreign phrase, a scientific word or a jargon word if you can think of an everyday English equivalent." | jargon |
| 6. "Break any of these rules sooner than say anything outright barbarous." | the WARN level: a warned word stays when it is the plain way to say the fact |
