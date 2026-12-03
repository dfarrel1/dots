Fixes review findings M1, M2, M3, M4, M5, M7 and S4 (agent-tools review).

| id | change |
|---|---|
| M1 | `worktree-reap`: when no remote has a trunk ref or `git cherry` fails, merge state is UNKNOWN, never merged. |
| M2 | Uncommitted tracked changes are saved with `git stash create` before removal. |
| M3 | No `git add -A`, no `commit --no-verify`, no wip commit at all: uncommitted work is never pushed. |
| S4 | The dirty check uses `status --ignored`: gitignored files hold the worktree. |
