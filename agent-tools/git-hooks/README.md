# git-hooks — one dispatcher for every repo

`hooks/<name>` are symlinks to `dispatch`. With git's global `core.hooksPath`
pointing at `hooks/` (`install-global --apply`), every git operation in every
repo runs `dispatch`, which:

1. in a repo carrying `.claude/agent-workflow.yaml` (and `master_readonly` not
   `false`), keeps the master worktree on the trunk: `pre-commit` refuses a
   commit there off the trunk, and `post-checkout` warns when a checkout leaves
   the trunk. `post-checkout` never touches HEAD, the index or the working
   tree unless the marker sets `master_guard: revert` (or
   `AGENT_MASTER_GUARD=revert`); then it runs a plain `git checkout <trunk>`,
   only when the tree is clean and HEAD is on a branch. Both checks stand aside
   while a rebase, bisect, merge, cherry-pick or revert is in progress. It also
   warns on a `track/<name>` commit without `[track: <name>]` (`commit-msg`);
2. always runs the repo's own `<common git dir>/hooks/<name>` with the same
   arguments and stdin, so pre-commit frameworks, LFS and hand-written hooks
   keep working under a global hooks path.

3. on `pre-push`, runs the scanner that git config names in `agent.prePushScan`
   with the hook's arguments and the pushed refs on stdin, and refuses the push
   when it exits non-zero. Set the key for a family of remotes, not globally:

   ```ini
   [includeIf "hasconfig:remote.*.url:**/<owner>/**"]
   	path = ~/.gitconfig.d/pre-push-scan.ini   # [agent] prePushScan = <scanner>
   ```

   A configured scanner that is missing or not executable refuses the push.
   `AGENT_PRE_PUSH_SCAN=off` skips it for one push.

A repo whose own `.git/hooks/<name>` already carries the master-guard checks
keeps them and the dispatcher's copy stays silent. A repo with a local
`core.hooksPath` never reaches the dispatcher. `AGENT_GIT_HOOKS=off` skips the
dispatcher's own checks for one command; the repo's hook still runs.

```bash
agent-tools/git-hooks/install-global            # show what would change
agent-tools/git-hooks/install-global --apply    # set it
agent-tools/git-hooks/install-global --remove   # unset it
```
