# agent-workflow (Claude Code plugin)

Hooks, skills and memory seeds for running several Claude Code sessions on one
repo without collisions. What runs where, the knobs, and how to switch it on:
[claude/README.md](../../README.md) in the dots repo.

Always on in every repo: the destructive-git guard, cold start (markers are kept
in `~/.claude/state/coldstart/`, so a cloned repo cannot plant one), the
temp-space sweep and the context-budget line (advisory; `AGENT_CONTEXT_BUDGET=off`). Opt-in: the agent-reference guard (`AGENT_REFERENCE_GUARD`)
and the container-VM guard (`AGENT_DOCKER_DESKTOP_GUARD`). Tests:
`hooks/tests/run-all.sh`.

Skills: `bus`, `closeout`, `coldstart`, `claude-md-frugality`, `design-work`,
`handoff`, `inchworm`, `iso`, `loose-end`, `merge-train`, `session-recover`, `unschmuckify`, `visualization`.

Install: `/plugin install agent-workflow --marketplace dfarrel1/dots`, or from a
local checkout, `claude plugin marketplace add <dots checkout>` then
`claude plugin install agent-workflow@dots`.
