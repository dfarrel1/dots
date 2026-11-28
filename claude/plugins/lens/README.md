# lens

A Claude Code mod that makes a working session readable while you watch it.

Claude Code shows tool calls as collapsed one-line rows and the model's reasoning as a grey one-line
summary. lens draws its own rows in the conversation, built from the session's reasoning and tool
results. The working model never reads these rows and spends no tokens on them; a small model (Haiku)
writes the narration in the background, at most one card every 35 seconds.

## Modes

| Command | What you see |
|---|---|
| `/lens guide` (default) | Narrated cards: a headline naming the file or command, one or two sentences of insight, an evidence label, the deciding lines as syntax-highlighted code, and a **Concept** line that teaches the idea underneath. Every six cards, an **Intent check**: the goal restated from your prompts, how the recent work serves it, and what is unverified or missing. |
| `/lens watch` | A timed step log: `✓`/`✗` for every tool call with clock time and duration, the first error line on a failure, and a live timer in the status line for anything still running. |
| `/lens both` | Both of the above. |
| `/lens off` | Nothing. |
| `/lens default <mode>` | The mode new sessions start in (`guide` unless set). The four commands above change only the current session. |
| `/lens files` | A pane listing every file the session read or changed, newest first. Press its number to open it in **key parts** view: the important ranges, each with a one-line reason, and the rest collapsed. `m` switches to the full file, `j`/`k` scroll, `b` goes back, Esc closes. |
| `/lens more [n]` | Expand the latest card (or the nth latest): the mechanism step by step, how to check it yourself, pitfalls, and a small diagram where one helps. Each card also has an **explain more** button. |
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

One line above the prompt in every session: mode, a sparkline of the last 16 steps' durations on a log scale
(so a slow step stands out), the session's card count, and how many decisions across all sessions need you.

```
◉ lens guide ┊ steps ▁▂▁▅▂▇▃▁ last 2m45s ┊ 7 cards ┊ ★ 1 needs you
```

## Decisions and the needs-you queue

Decision cards are classed **design decision**, **your call** (human accountability) or **default** (clear best
practice, proceeding unless you object). Each shows the recommendation, the other options with their consequences,
standard tags (shortcut, durable, risk to a live environment, risk to dependent services), free-text trade-offs,
and what happens if nobody answers. Your-call and design decisions a session waits on go into one queue
(`~/.claude/lens/asks`, mirrored to the agent bus where one exists). `/lens asks` opens it from any tab: pick an
option and the answer reaches the waiting session as its next prompt. The tab that last opened the queue raises a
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
