# agent-workflow (Claude Code plugin)

Hooks, skills and memory seeds for running several Claude Code sessions on one
repo without collisions. What runs where, the knobs, and how to switch it on:
[claude/README.md](../../README.md) in the dots repo.

Always on in every repo: the destructive-git guard, cold start (markers are kept
in `~/.claude/state/coldstart/`, so a cloned repo cannot plant one) and the
temp-space sweep and the context cap (`hooks/context-cap.sh`: past 200k tokens of context a session is told once to write its handoff, and session-recover's keeper restarts it from it; `AGENT_CONTEXT_CAP=<n>k` or `off`), and the wait-in-turn guard (`hooks/pretooluse-wait-in-turn-guard.sh`: a foreground sleep loop with a tool timeout over 180 s is refused and sent to `run_in_background`; `AGENT_WAIT_GUARD=off`, or `AGENT_ALLOW_WAIT=1` in one command). Opt-in: the agent-reference guard (`AGENT_REFERENCE_GUARD`)
and the container-VM guard (`AGENT_DOCKER_DESKTOP_GUARD`). Tests:
`hooks/tests/run-all.sh`.

Skills: `bus`, `closeout`, `coldstart`, `claude-md-frugality`, `design-work`,
`handoff`, `inchworm`, `iso`, `loose-end`, `merge-train`, `session-recover`, `unschmuckify` (stops AI agents from doing shoddy work, the kind that is painful to read or use and the kind that breaks; a router over `unschmuckify-writing`, `-documents`, `-ui`, `-code`, `-systems` and `-generated`), `visualization`.

Install: `/plugin install agent-workflow --marketplace dfarrel1/dots`, or from a
local checkout, `claude plugin marketplace add <dots checkout>` then
`claude plugin install agent-workflow@dots`.
