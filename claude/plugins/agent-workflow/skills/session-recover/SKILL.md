---
name: session-recover
description: Reopen Claude Code sessions that died when the computer restarted, ran out of battery, or the editor or terminal holding them closed. Finds every session that was active recently and has no live process, sorts the finished ones from the ones mid-work, publishes a review page for the finished ones, and reopens the rest in named vertical tabs (iTerm2), restarting the ones the operator names. Use whenever the operator says sessions were lost, killed, closed, or need to be reopened after a restart, crash or power loss.
allowed-tools: Bash, Read, Write, Artifact
---

# /session-recover — get lost sessions running again

Tool: `session-recover` (this plugin's `bin/`). Run it with your Bash tool; never hand
the operator commands to paste.

## 0. A terminal quit: reattach first

Sessions started from the `claude` shell function or opened by `session-recover` run on the
tmux server `claude` (`tmux -L claude`, settings in `tmux/claude-sessions.conf`); the terminal
tab only attaches to them. When the terminal quits, is force-quit, or crashes, those sessions
keep running, detached. Open a tab on each before anything else:

```bash
session-recover reattach --list        # what tmux still holds
session-recover reattach               # one named iTerm2 tab each (--terminal wezterm for WezTerm)
```

A computer restart ends the tmux server too; then continue with step 1. Opt-outs:
`CLAUDE_TMUX=off` (shell function), `SESSION_RECOVER_TMUX=off` or `"tmux": false` in
`~/.claude/lens/config.json` (session-recover).

## 1. Find the dead sessions

```bash
session-recover scan --hours 24        # widen --hours if the outage was longer
```

It lists every transcript under `~/.claude/projects/` that changed in the window and
has no live `claude` process (the registry in `~/.claude/sessions/` plus `ps`), and skips
the session running the scan. For each: id, project directory, title, last activity,
the last operator prompt, the last thing the session said, and a `looks finished` hint.

## 2. Sort them

Read each row's last prompt and last words. The hint only matches phrases like
"closed out clean", "safe to lose", "can be cut off"; judge from the text.

| Class | Signs | What happens |
|---|---|---|
| Finished | closed out, parked, "safe to lose", only waiting on an operator decision | review page, not reopened |
| Mid-work | open PRs it was driving, workers running, "waiting on CI", a question it just asked | reopened |

If the operator gave a number ("about five were done"), check your split against it
and say where it differs.

## 3. Review page for the finished ones

One HTML artifact: a summary table (session id, subject, last activity, state, waiting on
the operator), then per session **Completed / Not done / Waiting on you**, built from its
last message. Use real names (PRs, files, hosts). Publish it with the Artifact tool.

## 4. Reopen the rest

Write one spec per line, `<session-id>|<tab name>|<kick or ->`, and pipe it in. Add `--kick` only when
the operator asked for those sessions to be restarted:

```bash
session-recover open --kick <<'EOF'
<id>|release 1.0 push|kick
<id>|offboarding driver|-
EOF
```

- **Tab name:** two to five words that say what the session is doing. The tool fixes the
  name so Claude's own title updates can't replace it.
- **kick:** sends a restart prompt (the computer restarted; check PRs, CI, worktrees,
  background jobs and restart notes; restart workers; carry on). Use it for the sessions
  the operator asks to restart. It takes effect only with `open --kick` (or `"auto_kick": true`
  in `~/.claude/lens/config.json`); without it a `kick` line resumes idle and the tool says so.
  `-` resumes the session idle, waiting for the operator.
- **Terminal:** iTerm2 with tabs in a vertical list on the left (`brew install --cask iterm2`
  if it is missing). `--terminal wezterm` puts them in WezTerm tabs along the top instead.
- **Permissions:** each tab runs `claude --resume <id>` from the session's project directory,
  staggered 4 s apart, in the permission mode the transcript last recorded
  (`--permission-mode <mode>`), or Claude's default when none is recorded. It never adds
  `--dangerously-skip-permissions` unless asked: `open --skip-permissions`, or
  `"skip_permissions": true` in the config.

## Tab names stay put

iTerm2's built-in Claude Code trigger moves every tab running `claude` into its "workgroup", which
renames the tab "Chat". The `claude-session` profile that `open` writes has no triggers
(`"Triggers": []`), so the name it gives each tab stays. As a backup, `open` records each tab's name in
`~/.claude/session-recover/tab-names.json` and starts `session-recover keep-names`, which puts the
recorded name back within 5 seconds if anything changes it.

- Name a session opened some other way: `session-recover name <session-id> "<tab name>"`.
- One pass by hand: `session-recover keep-names --once`.

## Overwatch (opt-in)

Overwatch is one **◉ OVERWATCH** tab holding the needs-you queue and cross-session work maps from the lens
mod. It is off until turned on:

| Command | Effect |
|---|---|
| `session-recover overwatch enable` | turn it on and open it; while on, the keeper reopens it within about 2 minutes if it stops |
| `session-recover overwatch disable` (alias `close`, or `/lens overwatch close`) | turn it off; the keeper never reopens it, and this wins over the config key |
| `session-recover overwatch open` | open it once, without turning it on |
| `session-recover overwatch status` | on, off or disabled, and whether it is running |

`"overwatch": true` in `~/.claude/lens/config.json` also turns it on. It runs in `~/.claude/overwatch`
(override with `SESSION_RECOVER_OVERWATCH_DIR` or `"overwatch_dir"`), with Claude's default permissions
unless `"skip_permissions": true`.

### Stalls a supervisor must catch

A supervisor that checks work on a timer misses the stalls that cost the most time.

| Stall | Why a timed check misses it | The rule |
|---|---|---|
| A check every N minutes, waiting for "no progress for N minutes" | A stall that starts just after a check waits up to 2N before anyone acts | While a live operation runs, watch its output files every 5 minutes or less, and act when a posted result has gone unread or a posted go has gone unused for 3 to 5 minutes |
| The scheduled check fires only when the supervising session is idle | A busy supervisor runs its checks late or not at all | Run the watch in a session or background process that stays idle, never in the session doing the work |
| Two sessions each waiting for the other | Both are correctly "waiting", so nothing looks broken | Address every go, approval and match to the runner's own session and to its track, so a successor session gets it too. When a runner waits more than 5 minutes, read the screen of the session it waits on |
| The source a runner builds from changes mid-run | Nothing stalls; the next step fails on a stale tree | Freeze the source for the run with a file the merge tooling and the runner both refuse on. A hold that lives only in a message is not a hold |
| A retry overwrites a file a reviewer is reading | The reviewer judges the old content and stops the run for nothing | Each attempt writes a new file name (`_rev2`, `_rev3`); a posted file never changes |
| Two runners for one operation | The stale one can take a go meant for the other | The runner that holds the operation's lock runs it. Any other stops issuing steps; check that it has no step running and nothing unsaved before it is closed |

## Context cap

Every call re-reads the whole context, so a long session costs more per call the longer it runs. The
agent-workflow hook `hooks/context-cap.sh` (UserPromptSubmit, PostToolUse and Stop) reads the session's context from its
transcript (input + cache read + cache write of the newest assistant message). Past the cap it tells the session
once: `context is <N>k: stop your background shells, then save your handoff to
~/.claude/handoffs/<session>-<date>.md as the last step, with anything those shells were waiting for, then end your
turn. Keep it under 20 KB: open work, the facts it needs and the next step; name an earlier handoff, do not copy it.
Once you are idle the keeper starts a fresh session from it in this pane, and it never does while a background
shell runs`, and records `~/.claude/session-recover/context-cap/<session>.json`. PostToolUse reaches a session that works for hours without a prompt or a stop, such as a lead or a loop.

A handoff of 20 KB or more is sent back once, on the Stop after it was written: the session keeps the long version
under `~/.claude/handoffs/full/` and cuts the handoff down. The next session reads all of a handoff, so a lane that
copies each one into the next starts every session fuller than the last.

A subagent cannot be restarted from a handoff. Past the cap, read from its own transcript (`<session>/subagents/agent-<agent_id>.jsonl`), it is told once to finish the step it is on, then stop and report what it did, what it found and what is left. Its marker is `~/.claude/session-recover/context-cap/subagents/<agent_id>`, which the keeper does not read.

On each pass the keeper (`session-recover keep-names`, on the Mac and on a Linux host alike), for each
marker whose session was told in the last day, or is running and wrote a handoff in the last day, waits for the newest handoff file, unchanged for
30 seconds, and the old session idle (registry status idle, so not busy and no background shell running; transcript
unchanged for a minute). A session in a tmux or WezTerm pane is never replaced while its input box holds unsent text, while
no input box is on screen (a dialog is open), or, in tmux, within 5 minutes of a key press in its terminal. An iTerm2 tab
outside tmux is not closed while its box holds unsent text. After a day with neither, the keeper leaves the marker alone, and the hook tells the session
again if it is still working past the cap. Then it starts a fresh session (not a resume) in the
old session's folder and permission mode, told to read the handoff, with `AGENT_NAME` set to the window's name (with `-` for
spaces) so that agent-bus messages to `agent:<name>` reach every session of that lane, where the old session ran:

| Old session runs in | The keeper | State |
|---|---|---|
| a tmux pane | `tmux respawn-pane -k` with the fresh session, window keeps its name | `closed` |
| a WezTerm pane | `wezterm cli spawn` beside it in the same window, tab titled with the old tab's title, old pane killed | `closed` |
| neither, on a Mac | a new iTerm2 tab with the old tab's name; once the old session is idle its tab is closed | `opened`, then `closed` |
| neither, on Linux (the session has exited) | a new tmux window with the old name | `closed` |

A session whose transcript was written more than 10 minutes after its handoff kept working past it, so the handoff
no longer describes it: the keeper restarts nothing, clears the marker, and the cap tells the session again on its
next action.

A tmux window or WezTerm tab that nobody named gets the name set with `session-recover name`, else the session's own.

Every launcher (a restart, a resume, Overwatch) starts the session on the Claude account whose config folder
`~/bin/acct-best-dir.sh` prints, or the command in `SESSION_RECOVER_ACCOUNT_CMD`. Without that command, the default account.
It moves only to an account whose `projects` folder is `~/.claude/projects` (a link to it): an account with
its own `projects` sees none of the other transcripts and keeps its own settings, so the default account is used.

The pane is found from the old session's tty (`tmux list-panes`, `wezterm cli list`). Every decision, and
the reason a restart did not happen, is a line in `~/.claude/session-recover/context-cap/keeper.log`; the
marker's `waiting` field says what it waits for: the handoff, the session to go idle, or the operator.

Threshold: `AGENT_CONTEXT_CAP` (`150k`, `300000`; `off` disables), else `"context_cap"` in
`~/.claude/lens/config.json`, else 200k.

## Rules the tool already enforces

- **Clean environment.** Every tab unsets `CLAUDE*`, `VSCODE*` and `TERM_PROGRAM*` first.
  A `claude` started from inside another `claude` inherits `CLAUDE_CODE_CHILD_SESSION`,
  which turns transcript saving off; the session would be lost again on the next crash.
- **One process per session.** `open` skips a session that is already running. To move a
  session to another terminal, close its old tab first, and only when it is idle (no
  turn in progress, no workers or background jobs listed in its footer), or its current
  step and its workers stop.
- **iTerm2 first launch.** The tool launches iTerm2 before scripting it, since a
  never-opened iTerm2 has no AppleScript commands yet.

## 5. Report

One short reply: the review page link, which tabs were reopened (and which were
restarted with the prompt), and anything you could not reopen and why.

## Every computer

`session-recover publish` reports this computer's live sessions on the lens bus (`~/.claude/lens/config.json`),
only when they changed, so Overwatch on any computer can show them in `/lens overview`. The Mac keeper runs it every 5
minutes. On a Linux machine, run it as a user service:
`systemctl --user enable --now session-publish.service` with `ExecStart=… session-recover publish --loop`.

## Changing this

The skill is this file (dfarrel1/dots `claude/plugins/agent-workflow/skills/session-recover/SKILL.md`); the tool is
`claude/plugins/agent-workflow/bin/session-recover` (scan, open, name, keep-names, overwatch). On a Mac the keeper
starts at login from the LaunchAgent `io.dlf-dds.session-keeper`, in any terminal, and logs to
`~/Library/Logs/session-keeper.log`. Install it, and re-run after each dots pull so the keeper runs the new code:
`xtra/launchagents/session-keeper-install.sh`. Only one keeper runs: a second one exits at start. To change any of it, tell a
session "change session-recover: <what you want>"; it edits in a dots worktree, opens a PR, and the merged version
is what every session and the keeper run.

## Live view: session-top

`session-top` is a live view of every session on every computer, like `top`: state (● working,
○ waiting for you, ⏸ stopped at a usage limit), time since the transcript last changed, CPU and memory,
the last 10 minutes of activity one cell per minute, and the latest reply. It refreshes every 2 s and
reads the other computers named in `~/.claude/lens/config.json` (`"machines": ["other-mac"]`) every
10 s over ssh, running `session-top --json` when it is on that computer's PATH, else this script's path
relative to the home folder; set `"remote_cmd"` (a string, or `{"host": "command"}`) or
`SESSION_TOP_REMOTE_CMD` when it lives elsewhere. Enter jumps to that session's iTerm2 tab; `d` shows the last
question and reply. It costs no model calls. The Overwatch overview (`/lens overview`) is the
summarized snapshot; session-top is the live one.

The live view groups sessions by computer, then by project (the repository each runs in). Each computer
has one colour: its chip in the second header line (with its own counts and how fresh its data is), its
full-width heading bar, and a `▌` in the left gutter of every row it owns; the heading stays pinned at the
top while that computer's rows scroll by. A session that is working, asking, or spoke in the last hour gets
two lines: its name, work-map progress (`▰▰▱▱ 2/4`) and time since its last question or reply, then its
current step and latest reply; older idle sessions get one line. A session whose only activity is an open
background command counts as waiting, not working. Space expands a session to its steps, ETA, last question and reply.
Sessions you named always show; unnamed worker sessions fold once quiet for 30 minutes. The summary
at the top is Overwatch's plain-words overview (moving, stuck, needs you, duplicated), which Overwatch
rewrites into `~/.claude/lens/overview.json` at most every 15 minutes, and only when a map, a session's
activity or the asks count changed.
