# Claude Code agent workflow

Working machinery for running several Claude Code sessions on one machine and
one repo without collisions, shared by every repo instead of copied into each.

| Part | Where | Installed as |
|---|---|---|
| Plugin `agent-workflow`: hooks, skills, memory seeds | `claude/plugins/agent-workflow/` | Claude Code plugin from this repo's marketplace (`.claude-plugin/marketplace.json`), enabled at user scope |
| `work` CLI: tracks, session bus, clusters | `agent-tools/work/` | `go install ./agent-tools/work` |
| Session tools: `claude-session`, `worktree-reap`, `closeout-check`, `coldstart`, `next-id`, `aw-config`, `aw-seed-memories` | `agent-tools/bin/` | on PATH via `profile/claude.sh` |
| Git hooks dispatcher | `agent-tools/git-hooks/` | global `core.hooksPath` (`install-global --apply`) |
| CI gate templates | `agent-tools/ci/` | copied per repo by `claude-adopt --ci` |
| `claude-adopt` | `profile/claude.sh` | shell function |

## What runs where

The plugin fires in every session in every repo. Its parts split in two:

| Always on (every repo) | Only in repos carrying `.claude/agent-workflow.yaml` |
|---|---|
| destructive-git guard (refuses) | master-worktree write guard (refuses) |
| container-VM launch guard (refuses; opt-in, see knobs) | master-worktree git guard (refuses) |
| agent-reference guard on commits and PR bodies (refuses; opt-in, see knobs) | session-bus delivery |
| wait-in-turn guard: a foreground sleep loop or `watch` that may run past 180 s (refuses; on by default, see knobs) | |
| cold start (marker in `~/.claude/state/coldstart/`, never a file the repo carries) | handoff nudges (PreCompact, Stop, SessionEnd) |
| session-title rule | tracker context and release reminder |
| temp-space sweep: sessions idle 72 h with no live process at start, a warning when disk is low, own dir at end only if opted in (`scratch-sweep`) | stash refusal in the destructive-git guard |

Every hook does nothing when the repo's own `.claude/settings.json` still wires
a hook of the same name, so a repo that carries its own copies is not served
twice while it migrates. Every hook other than the three refusing guards fails
open; the wait-in-turn guard also fails open.

Knobs are `AGENT_*`; the older `GOAT_*` names are accepted as aliases.

| Knob | Effect |
|---|---|
| `AGENT_ALLOW_DESTRUCTIVE_GIT=1 <cmd>` | one-shot override of the destructive-git guard (in the command) |
| `AGENT_ALLOW_MASTER_GIT_MUTATE=1 <cmd>` | one-shot override of the master-worktree git guard (in the command) |
| `AGENT_ALLOW_DOCKER_DESKTOP=1 <cmd>` | one-shot override of the container-VM guard (in the command) |
| `AGENT_ALLOW_AGENT_REFS=1 <cmd>` | one-shot override of the agent-reference guard (in the command) |
| `AGENT_ALLOW_MASTER_WRITE=1` | session-wide override of the master-worktree write guard (set before `claude`) |
| `AGENT_DOCKER_DESKTOP_GUARD=on`, or the file `~/.config/agent-workflow/docker-desktop-guard`, or `container_vm_guard: on` in the marker | turn the container-VM guard on (off by default); `=off` beats the file and the marker |
| `AGENT_DOCKER_DESKTOP_OK=1`, or the file `~/.config/agent-workflow/docker-desktop-allowed` | with the guard on, machine-wide container-VM opt-out; `AGENT_DOCKER_DESKTOP_SENTINELS` lists more sentinel files |
| `AGENT_REFERENCE_GUARD=on\|strict`, or `agent_refs: on\|strict` in the marker | turn the agent-reference guard on (off by default). `on` allows Claude Code's default `Co-Authored-By: Claude` trailer; `strict` refuses it too; `=off` beats the marker |
| `AGENT_ALLOW_WAIT=1 <cmd>` or `FOREMAIN_ALLOW=wait-in-turn <cmd>` | one-shot override of the wait-in-turn guard (in the command) |
| `AGENT_WAIT_GUARD=off` (alias `FOREMAIN_WAIT_GUARD`), or the file `~/.config/agent-workflow/wait-guard-off` | turn the wait-in-turn guard off for the session or the machine |
| `AGENT_COLDSTART=off`; `AGENT_COLDSTART_DIR` | no cold start; where markers live (`~/.claude/state/coldstart`) |
| `AGENT_SCRATCH_SWEEP=off`; `AGENT_SCRATCH_STALE_HOURS`, `AGENT_SCRATCH_DISK_MIN_GB`, `AGENT_SCRATCH_SELF_MAX_GB` | no temp-space sweep; its limits (72 h idle, 5 GB free, 2 GB per session) |
| `AGENT_SCRATCH_REMOVE_ON_END=on` | remove a session's own temp dir when it ends (off by default, so `--resume` finds its scratchpad) |
| `AGENT_CLOSEOUT_PROTOCOL=off` | `/closeout` skips itself |
| `AGENT_BUS_INFO_CAP`, `AGENT_BUS_WARN_CAP`, `AGENT_BUS_CATCHUP_HOURS`, `AGENT_BUS_CATCHUP_TRUNC` | bus delivery limits (5, 8, 24, 300) |
| `AGENT_GIT_HOOKS=off <git cmd>` | skip the dispatcher's own checks for one command |

## Switching it on

```bash
claude plugin marketplace add <path to this dots checkout>
claude plugin install agent-workflow@dots
go install github.com/dfarrel1/dots/agent-tools/work@latest
agent-tools/git-hooks/install-global --apply
```

Then, per repo that should use worktrees, the bus and the tracker:

```bash
claude-adopt            # writes .claude/agent-workflow.yaml and .gitignore lines; commit them
```

`clone` (profile/git.sh) runs `claude-adopt --local` after every clone, which
only keeps the workflow's runtime files out of `git status` through
`.git/info/exclude`.

## Tests

```bash
claude/plugins/agent-workflow/hooks/tests/run-all.sh
agent-tools/tests/run.sh
(cd agent-tools/work && go test ./...)
claude plugin validate claude/plugins/agent-workflow && claude plugin validate .
```
