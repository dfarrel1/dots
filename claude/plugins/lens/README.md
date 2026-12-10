# lens

A Claude Code mod that makes a working session readable while you watch it.

Claude Code shows tool calls as collapsed one-line rows and the model's reasoning as a grey one-line
summary. lens draws its own rows in the conversation, built from the session's reasoning and tool
results. The working model never reads these rows and spends no tokens on them; a small model (Haiku)
writes the narration in the background, at most one card every 35 seconds.

## Modes

| Command | What you see |
|---|---|
| `/lens guide` (default) | Narrated cards, one line each: the evidence glyph, a two-character code, the one fact, and `/lens more <code>` for the rest (insight, evidence, the deciding lines as highlighted code, and a **Concept** line). A card whose point is already in the agent's reply is not printed (a fixed word and number overlap test, no model call); `/lens list` still shows it, marked `(in reply)`. Every six cards, an **Intent check**, printed only when something is unverified or missing. |
| `/lens watch` | A timed step log: `✓`/`✗` for every tool call with clock time and duration, the first error line on a failure, and a live timer in the status line for anything still running. |
| `/lens both` | Both of the above. |
| `/lens off` | Nothing. |
| `/lens default <mode>` | The mode new sessions start in (`guide` unless set). The four commands above change only the current session. |
| `/lens files` | A pane listing every file the session read or changed, newest first. Press its number to open it in **key parts** view: the important ranges, each with a one-line reason, and the rest collapsed. `m` switches to the full file, `j`/`k` scroll, `b` goes back, Esc closes. |
| `/lens list` | The last 20 cards, one line each with its code, oldest first, and how many were not printed because the reply already said them. |
| `/lens more [code]` | One card in full, by the code shown on it (latest if omitted). |
| `/lens deeper [code]` | The narrator expands a card: the mechanism step by step, how to check it yourself, pitfalls, and a small diagram where one helps. |
| `/lens cards compact\|full` | One line per card (the default) or the bordered boxes. Saved as `"cards"` in `~/.claude/lens/config.json`. |
| `/lens example` | Sample output for the current mode. |
| `/lens cost` | The narrator's token use in this session (Haiku calls, input and output tokens). |
| `/lens persona <who is watching>` | Tunes the narration to the reader, for example `/lens persona a new team member who knows Python but not Kubernetes`. |

### Evidence labels

| Label | Meaning |
|---|---|
| `● verified` | Shown by a command's output, a test, a measurement, or an external source named in the session. |
| `◐ inferred` | Reasoned from partial evidence and not yet checked. |
| `○ guess` | The agent is proceeding on an assumption to get through the work. |

## The band

One line above the prompt in every session, in plain words: mode, how many steps the session has run and how many
failed, the slowest step and its time, the card count, and how many decisions across all sessions need you.

```
◉ lens guide ┊ ★ 2 need you · /needs shows it ┊ 7 cards · /lens list ┊ 34 steps, 2 failed ┊ slowest: npm test 2m45s
```

Every line lens prints is cut to the terminal width with `…`, so a burst of output cannot wrap and misdraw it.

## Art and charts

- **The fun rotation:** at most one card every 15 minutes, in a dotted `┈ ┊` frame that nothing else
  in lens draws: real quotes with a tiny visualization of the idea (each checked against a source),
  pieces made fresh by the model (captioned "made fresh, not a quote"), and any packs you add (goat
  trading cards, flashcards). Chosen by odds, not order (`/lens art weights mind=4 fresh=1 goat=1
  card=1`); each deck is dealt without repeats. `/fun` shows one now, `/nofun` turns it off.
  Flashcards are captioned **◇ flashcard · real concept**; everything else **✦ for fun**. Cards that
  carry information about your work say **▤ data:** and where it comes from. The same packs work in
  any terminal through the `fun` command (`fun/README.md`).
- **What the work is:** one classifier for the time and token cards, the same rule as foremAIn's usage view.
  Work: `edit` (Edit, Write), `read` (Read, Grep, Glob, web fetch and search, and the read-only shell commands
  `cat`, `grep`, `rg`, `head`, `tail`, `ls`, `wc`, `sed -n` without `-i`, `find` without `-exec`/`-delete`), and
  `build-test` (cargo, npm, pnpm, yarn, make, just, pytest, go, tsc, rustc, node, deno, bun, mvn, gradle).
  Overhead: `git-pr` (git, gh), `ci-poll` (`gh pr checks`, `gh run`, `gh pr view`, `--watch`), `wait` (sleep, until,
  while, wait, Monitor, TaskOutput, TaskStop), `messaging` (abus, `foremain bus`, SendMessage, Agent, Task),
  `status` (a reply with no tool call, TodoWrite) and `tooling` (any other tool). Other, shown but never work:
  `remote` (ssh, scp, rsync, curl, wget) and `shell-unclassified`. A shell command is classed by its first real
  program: segments split on `&&` and `;`, skipping `cd`, `export` and `NAME=value`, then the wrappers `timeout <n>`,
  `nohup`, `time`, `env`, `nice`, `sudo` and `exec`.
- **Where the time went:** time per class, from measured step times. One line on request (`/lens time`) or with the
  hourly work map; `/lens more <code>` shows the bars.
- **Where the tokens went:** the same classes, measured in tokens from the session's own transcript. Each model call
  goes to its first tool call. Each row shows its share of the weighted total and its context re-read (cache read),
  new input (input plus cache write) and output. Weighted = input + 1.25 x cache write + 0.1 x cache read + 5 x
  output. The headline reads context re-read / work / overhead / other as shares of the weighted total: context
  re-read is the cache-read part of every call (the whole context read again), and the classes share the rest, so a
  coordinator's git, bus and wait calls are not shown as the cost when the cost is re-read. The rows keep their whole
  weighted shares; subagents' own transcripts are one extra row. The transcript is read forward from a cursor, never re-read. One line on request (`/lens tokens`, or
  `/lens tokens <session id or transcript path>` for another session) or with the hourly work map; `/lens more <code>`
  shows the table.

## Work maps

Every 10 minutes or 8 cards lens updates a **work map** of the session: the mainline steps (✓ done, ● active, ○ to do,
✗ blocked), offshoots that cropped up, parallel sidequests, and an estimated finish with what it rests on. It prints at
most once an hour unasked, one line per lane: `mainline 3/7 ● <current item>`. Finished items and items not touched
in 24 hours leave the map. `/lens more <code>` shows the full map; `/lens map` shows it now; `/lens map all` shows one line per active session; `/lens map inactive` lists sessions
that went quiet with work unfinished.

## Overview of everything

`/lens overview` (by request, usually in Overwatch) shows every session on every computer, grouped by computer: a
progress bar of its mainline, the current step, active or idle for how long, its ETA, and a short written summary of
what is moving, what is stuck and what needs you. Work maps travel between computers on an agent bus (abus): the bus named in `~/.claude/lens/config.json`
(`{"bus": "lens"}`), or `/lens bus <name>`. Use a bus of its own that no repository declares, so its traffic is never
injected into sessions. Each computer also runs `session-recover publish` (the Mac keeper does it every 5 minutes; on
Linux a user service), so every live session on every computer appears in the overview, with its full work map where
lens has built one and a basic report (last prompt, last reply, idle time) otherwise.

## Accounts

`/lens accounts`, and the top of the Overwatch tab, show each computer's Claude accounts (the default `~/.claude` and
every `~/.claude-acct-<name>/`): the email, the sessions using it, the 5-hour and weekly limits with their reset times,
and MAXED with the reset time and the time left when a limit is at 100%. The data comes from `claude-accounts`
(agent-workflow/bin), whose collector runs `claude -p /usage` per account at most every 10 minutes under a lock and
writes `~/.claude/lens/accounts/<computer>.json`; copies of other computers' caches arrive there over ssh (the
`machines` in `~/.claude/lens/config.json`). lens only starts the collector and reads the cache; past 30 minutes a
cache shows as stale. Off: `CLAUDE_ACCOUNTS=off` or `"accounts": false` in the config.

Under the ACCOUNTS heading (Overwatch tab, `/lens overview`, and `session-top`), one line per agent bus:
`bus team: last from desk-2 1m`, the peer heard from most recently. Warn colour when the bus has been quiet past 15
minutes or abus reports a warning, alert colour past an hour. It comes from `claude-accounts bus`, which reads a cache
that `abus health --json` refreshes in the background at most every 2 minutes; without abus nothing is shown.

## Overwatch

One tab, **◉ OVERWATCH**, holds the needs-you queue, raises a macOS notification per new ask, and shows every
active session's map every 30 minutes and inactive unfinished work every hour. Its plain-words summary for
`session-top` is refreshed at most every 15 minutes, and only when something it summarizes changed.

Overwatch is opt-in. `session-recover overwatch enable` (or `"overwatch": true` in `~/.claude/lens/config.json`)
turns it on, and the session-recover keeper then reopens it whenever it is not running.
`session-recover overwatch disable` or `/lens overwatch close` turns it off, and the keeper does not bring it
back. It starts in `~/.claude/overwatch` with Claude's default permissions; `"skip_permissions": true` in the
config starts it with `--dangerously-skip-permissions`.

Example and test output is labelled **NOTIONAL**.

## Decisions and the needs-you queue

Decision cards are classed **design decision**, **your call** (human accountability) or **default** (clear best
practice, proceeding unless you object). A decision card appears only when the agent's reply asks the operator
something, and it carries only what the reply says:

| Part | Where it comes from |
|---|---|
| Options | the options the reply names; the narrator copies the words naming each, and an option whose words are not in the reply is dropped. Fewer than two left: the card is a plain Yes / No. |
| ★ (recommended) | the reply's own recommendation sentence, which must appear in the reply. The star goes to the option sharing the most words with it, words in a rejected clause ("not wait for ...") counting against an option, and only when one option leads outright. No such sentence: no star. |
| If silent | only the reply's own words on what happens without an answer; otherwise left out. |

Each option shows its consequence and
standard tags (shortcut, durable, risk to a live environment, risk to dependent services), each with a one-line
reason naming the mechanism and, for risks, the obvious mitigation. Tags are optional and most options carry none;
a risk tag needs a named mechanism (git operations are never a live-environment risk) or it is dropped, free-text trade-offs,
and what happens if nobody answers. Your-call and design decisions a session waits on go into one queue
(`~/.claude/lens/asks`, mirrored to the agent bus where one exists). `/lens asks` opens it from any tab: pick an
option and the answer reaches the waiting session as its next prompt. `/needs` (or `/lens ask`) shows the oldest open
ask as the newest card in the current session, so it is the last thing on screen; `/needs 2` shows the next one. The
status line says `★ 1 needs you · /needs shows it` whenever something is waiting. The tab that last opened the queue raises a
macOS notification for each new ask. `/lens doc` writes a one-page HTML explainer of a decision and opens it.

## Code

- A card's snippet is read from the real file when the card names one (`path:start-end`): true text and
  line numbers with two lines of context, under an editor-style header (file, language, line range),
  drawn at full width below the card in the engine's own highlighter.
- Every successful Edit becomes a red and green diff card, numbered from where the change now sits in
  the file, built from the edit itself rather than by the narrator.

## Measured cost

On one real task (read a 500-line file, edit it, verify it) the narrator made 5 Haiku calls, 9,797 input
and 4,702 output tokens, against 572,468 input and 5,229 output tokens for the working model in the same
window: about 2.5% by token count, on a cheaper model. `/lens cost` shows the figure for any session.

## Install

```
/plugin marketplace add dfarrel1/dots
/plugin install lens@dots
```

Turn on thinking summaries so the narrator can read the model's reasoning; with them off, the API
redacts it and lens narrates from tool calls and messages alone:

```json
{ "showThinkingSummaries": true }
```

## How it works

- `turn.step` reads the model's streamed thinking and text without changing them.
- `tool.call` times every call and records its result; this is the step log and the narrator's input.
- A background timer sends recent events to Haiku with `$.model.complete` and places the card it
  returns with `$.ui.place`; `ui.render` draws it, with code in the engine's own highlighter.

Requires Claude Code 2.1.314 or later with mods enabled (on by default in the terminal from 2.1.287).

## Changing lens

- Everything lens draws is in `hooks/register.tsx`; its stored shapes are in `types/index.d.ts`. The narrator's
  instructions are the `SYSTEM`, `INTENT_SYSTEM`, `MAP_SYSTEM`, `MORE_SYSTEM`, `KEY_SYSTEM` and `DOC_SYSTEM` strings.
- The easy way: tell any Claude Code session "change lens: <what you want>". It edits this folder in a worktree,
  runs `claude plugin validate claude/plugins/lens`, opens a pull request in dfarrel1/dots, and once merged every
  new session gets it (a running session picks it up with /reload-plugins).
- Timings and limits are constants at the top of the file: `NARRATE_EVERY_MS`, `INTENT_EVERY_BEATS`,
  `REMIND_EVERY_CARDS`, `REMIND_MIN_MS`, `MAP_EVERY_MS`, `MAP_EVERY_CARDS`, and the narrator model `NARRATOR_MODEL`.
- lens prints where it is defined in its help (`/lens`) and in its periodic reminder line.
