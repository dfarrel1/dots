# agent-workflow (Claude Code plugin)

Hooks, skills and memory seeds for running several Claude Code sessions on one
repo without collisions. What runs where, the knobs, and how to switch it on:
[claude/README.md](../../README.md) in the dots repo.

Always on in every repo: the destructive-git guard, cold start (markers are kept
in `~/.claude/state/coldstart/`, so a cloned repo cannot plant one) and the
temp-space sweep and the context cap (`hooks/context-cap.sh`: past 200k tokens of context a session is told once, at a prompt, after a tool call or at a stop, to write its handoff, and session-recover's keeper restarts it from it; a subagent past 200k is told once to finish its step, report and stop; `AGENT_CONTEXT_CAP=<n>k` or `off`), and the foreground-wait guard (`hooks/pretooluse-foreground-wait-guard.sh`: a foreground Bash loop that sleeps until a cloud-horse job or a CI run ends, any other loop whose sleep is 20 s or more, a single `sleep` of 60 s or more, `gh pr checks --watch` and `gh run watch` are refused with a request to run the same command with `run_in_background`; `AGENT_FOREGROUND_WAIT_GUARD=off`). Opt-in: the agent-reference guard (`AGENT_REFERENCE_GUARD`)
and the container-VM guard (`AGENT_DOCKER_DESKTOP_GUARD`). Tests:
`hooks/tests/run-all.sh`.

Skills: `ascii-art` (text diagrams and card art, checked by `foremain ci ascii-art`), `bus`, `closeout`, `coldstart`, `claude-md-frugality`, `design-work`,
`handoff`, `inchworm`, `iso`, `loose-end`, `merge-train`, `session-recover`, `unschmuckify` (stops AI agents from doing shoddy work, the kind that is painful to read or use and the kind that breaks; a router over `unschmuckify-writing`, `-documents`, `-ui`, `-tables`, `-code`, `-systems` and `-generated`), `visualization`.

Install: `/plugin install agent-workflow --marketplace dfarrel1/dots`, or from a
local checkout, `claude plugin marketplace add <dots checkout>` then
`claude plugin install agent-workflow@dots`.
