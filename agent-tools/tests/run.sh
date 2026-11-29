#!/usr/bin/env bash
# run.sh — hermetic tests for agent-tools: aw-config, next-id, worktree-reap,
# closeout-check, aw-seed-memories, the git-hooks dispatcher and claude-adopt.
# Every repo, remote and HOME is a temp directory; nothing global is touched.
set -u
HERE="$(cd "$(dirname "$0")/.." && pwd)"
DOTS="$(cd "$HERE/.." && pwd)"
export PATH="$HERE/bin:$PATH"
unset CLAUDE_PROJECT_DIR GH_REPO
T="$(cd "$(mktemp -d)" && pwd -P)"; trap 'rm -rf "$T"' EXIT
export HOME="$T/home"; mkdir -p "$HOME"
export GIT_CONFIG_GLOBAL="$T/gitconfig"; : > "$GIT_CONFIG_GLOBAL"
git config --global user.email t@t.test; git config --global user.name t
git config --global init.defaultBranch main

PASS=0; FAIL=0
ok()   { PASS=$((PASS + 1)); echo "ok    $1"; }
bad()  { FAIL=$((FAIL + 1)); echo "FAIL  $1"; [ -n "${2:-}" ] && printf '%s\n' "$2" | sed 's/^/      /' | head -15; }
check() { local label="$1"; shift; if "$@"; then ok "$label"; else bad "$label"; fi; }

newrepo() { # newrepo <dir> : repo with one commit and a bare origin
  git init -q "$1"; git -C "$1" commit -q --allow-empty -m init
  git init -q --bare "$1.origin.git"; git -C "$1" remote add origin "$1.origin.git"
  git -C "$1" push -q origin main; git -C "$1" fetch -q origin
}

# --- aw-config -------------------------------------------------------------
R="$T/cfg"; newrepo "$R"
check "aw-config: default without marker"   test "$(cd "$R" && aw-config trunk main)" = main
check "aw-config: --marker fails without one" bash -c "cd '$R' && ! aw-config --marker >/dev/null"
mkdir -p "$R/.claude"; printf 'trunk: develop  # comment\nbus: "team"\n' > "$R/.claude/agent-workflow.yaml"
check "aw-config: value, comment stripped"  test "$(cd "$R" && aw-config trunk main)" = develop
check "aw-config: quotes stripped"          test "$(cd "$R" && aw-config bus "")" = team
check "aw-config: --slug from origin"       test -n "$(cd "$R" && aw-config --slug)"
git -C "$R" remote add up git@example.invalid:some-org/some-repo.git
check "aw-config: --slug scp form"          test "$(cd "$R" && aw-config --slug up)" = some-org/some-repo

# --- next-id ---------------------------------------------------------------
R="$T/ids"; newrepo "$R"
mkdir -p "$R/docs/adr" "$R/docs/findings"; touch "$R/docs/adr/0007-a.md" "$R/docs/findings/F-012-x.md"
git -C "$R" add -A; git -C "$R" commit -q -m ids; git -C "$R" push -q origin main; git -C "$R" fetch -q origin
git -C "$R" checkout -q -b side; touch "$R/docs/adr/0009-b.md"; git -C "$R" add -A; git -C "$R" commit -q -m b
git -C "$R" push -q origin side; git -C "$R" fetch -q origin; git -C "$R" checkout -q main
out="$(cd "$R" && next-id 2>&1)"
check "next-id: sees the unmerged branch's ADR" grep -q 'ADR      0*10$\|ADR      10$' <<< "$out"
check "next-id: next finding"                    grep -q 'finding  F-013' <<< "$out"
mkdir -p "$R/.claude" "$R/records/decisions"; printf 'adr_dir: records/decisions\n' > "$R/.claude/agent-workflow.yaml"
touch "$R/records/decisions/0040-c.md"; git -C "$R" add -A; git -C "$R" commit -q -m c; git -C "$R" push -q origin main; git -C "$R" fetch -q origin
out="$(cd "$R" && next-id 2>&1)"
check "next-id: adr_dir from the marker"         grep -q 'ADR      41' <<< "$out"

# --- worktree-reap ---------------------------------------------------------
R="$T/reap"; newrepo "$R"
git -C "$R" worktree add -q "$R/.claude/worktrees/done" -b track/done origin/main 2>/dev/null
git -C "$R" worktree add -q "$R/.claude/worktrees/wip" -b track/wip origin/main 2>/dev/null
echo x > "$R/.claude/worktrees/wip/f"
out="$(cd "$R" && worktree-reap 2>&1)"
check "worktree-reap: merged worktree planned REAP" grep -qE '^REAP +track/done' <<< "$out"
check "worktree-reap: dirty worktree held"          grep -qE '^HOLD +track/wip' <<< "$out"
check "worktree-reap: dry run removes nothing"      test -d "$R/.claude/worktrees/done"
out="$(cd "$R" && worktree-reap --apply --yes 2>&1)"
check "worktree-reap: --apply reaps merged"         test ! -d "$R/.claude/worktrees/done"
check "worktree-reap: --apply keeps the dirty one"  test -f "$R/.claude/worktrees/wip/f"

# No remote trunk ref: merge state is unknown, which must never read as merged.
R="$T/reap-noremote"; git init -q "$R"; git -C "$R" commit -q --allow-empty -m init
git -C "$R" worktree add -q -b track/x "$T/reap-noremote-wt" 2>/dev/null
echo hi > "$T/reap-noremote-wt/f"; git -C "$T/reap-noremote-wt" add f; git -C "$T/reap-noremote-wt" commit -q -m unpushed
out="$(cd "$R" && worktree-reap --apply --yes 2>&1)"
check "worktree-reap: no remote trunk, not REAP"     bash -c "! grep -qE '^REAP +track/x' <<< '$out'"
check "worktree-reap: no remote trunk, dir kept"     test -f "$T/reap-noremote-wt/f"
check "worktree-reap: no remote trunk, branch kept"  git -C "$R" show-ref --verify --quiet refs/heads/track/x
out="$(cd "$R" && worktree-reap --apply --yes --idle-days 1 2>&1)"
check "worktree-reap: no remote, idle, still kept"   test -f "$T/reap-noremote-wt/f"

# An old branch with uncommitted work, and every commit failing (broken signing).
R="$T/reap-snap"; newrepo "$R"; W="$T/reap-snap-wt"
git -C "$R" worktree add -q -b track/y "$W" origin/main 2>/dev/null
echo work > "$W/g"; git -C "$W" add g
GIT_AUTHOR_DATE=2026-01-01T00:00:00 GIT_COMMITTER_DATE=2026-01-01T00:00:00 git -C "$W" commit -q -m old
echo "uncommitted precious edit" > "$W/precious.txt"
git config --global commit.gpgsign true; git config --global user.signingkey DEADBEEFNOTAKEY
out="$(cd "$R" && worktree-reap --apply --yes --idle-days 1 2>&1)"
check "worktree-reap: untracked file is HOLD"        grep -qE '^HOLD +track/y .*untracked' <<< "$out"
check "worktree-reap: untracked file survives"       test -f "$W/precious.txt"
check "worktree-reap: never says preserved on hold"  bash -c "! grep -q 'REAPED *track/y' <<< '$out'"
rm "$W/precious.txt"; echo "edited tracked file" > "$W/g"
out="$(cd "$R" && worktree-reap --idle-days 1 2>&1)"
check "worktree-reap: fresh edit on old branch idle 0" grep -qE '^HOLD +track/y .*idle 0d' <<< "$out"
touch -t 202601010000 "$W/g"
out="$(cd "$R" && worktree-reap --apply --yes --idle-days 1 2>&1)"
snap="$(git -C "$R" for-each-ref --format='%(refname)' 'refs/reap-snapshots/track/y/')"
check "worktree-reap: dirty edit saved to a local ref" test -n "$snap"
check "worktree-reap: snapshot holds the edit"       test "$(git -C "$R" show "$snap:g" 2>/dev/null)" = "edited tracked file"
check "worktree-reap: edit never pushed"             test "$(git -C "$R.origin.git" show track/y:g 2>/dev/null)" = work
check "worktree-reap: no commit made (hooks intact)" test "$(git -C "$R.origin.git" rev-list --count track/y 2>/dev/null)" = 2
check "worktree-reap: snapshot path reported"        grep -q "saved locally at refs/reap-snapshots/track/y/" <<< "$out"
git config --global --unset commit.gpgsign; git config --global --unset user.signingkey

# Gitignored files exist nowhere else; a merged worktree carrying them is held.
R="$T/reap-ign"; newrepo "$R"
printf '.env\n' > "$R/.gitignore"; git -C "$R" add .gitignore; git -C "$R" commit -q -m ign; git -C "$R" push -q origin main; git -C "$R" fetch -q origin
git -C "$R" worktree add -q "$R/.claude/worktrees/m" -b track/m origin/main 2>/dev/null
echo SECRET=1 > "$R/.claude/worktrees/m/.env"
out="$(cd "$R" && worktree-reap --apply --yes 2>&1)"
check "worktree-reap: gitignored file is HOLD"       grep -qE '^HOLD +track/m .*gitignored' <<< "$out"
check "worktree-reap: gitignored file survives"      test -f "$R/.claude/worktrees/m/.env"
out="$(cd "$R" && worktree-reap --apply --yes --allow-ignored 2>&1)"
check "worktree-reap: --allow-ignored reaps it"      test ! -d "$R/.claude/worktrees/m"

# A removal git refuses (a locked worktree) is reported; no rm -rf fallback.
git -C "$R" worktree add -q "$R/.claude/worktrees/l" -b track/l origin/main 2>/dev/null
echo keep > "$R/.claude/worktrees/l/inside-locked"; git -C "$R/.claude/worktrees/l" add inside-locked
GIT_AUTHOR_DATE=2026-01-01T00:00:00 GIT_COMMITTER_DATE=2026-01-01T00:00:00 git -C "$R/.claude/worktrees/l" commit -q -m old
git -C "$R" push -q origin track/l; git -C "$R" fetch -q origin
git -C "$R" worktree lock "$R/.claude/worktrees/l"
out="$(cd "$R" && worktree-reap --apply --yes --idle-days 1 2>&1)"
check "worktree-reap: locked worktree not deleted"   test -f "$R/.claude/worktrees/l/inside-locked"
check "worktree-reap: removal failure reported"      grep -q 'FAILED' <<< "$out"
check "worktree-reap: branch kept on failed removal" git -C "$R" show-ref --verify --quiet refs/heads/track/l

# --- closeout-check --------------------------------------------------------
R="$T/close"; newrepo "$R"
out="$(cd "$R" && PATH="$HERE/bin:/usr/bin:/bin" closeout-check 2>&1)"; rc=$?
check "closeout-check: no gh is NOT a pass"         test "$rc" = 1
check "closeout-check: repo from origin"            grep -q "on .*close.origin" <<< "$out"
echo dirt > "$R/dirt"
out="$(cd "$R" && PATH="$HERE/bin:/usr/bin:/bin" closeout-check 2>&1)"
check "closeout-check: dirt is OUTSTANDING"         grep -q 'OUTSTANDING: 1 uncommitted' <<< "$out"

# --- aw-seed-memories ------------------------------------------------------
R="$T/seed"; newrepo "$R"
MEM="$HOME/.claude/projects/$(printf '%s' "$R" | sed 's|[/.]|-|g')/memory"
out="$(cd "$R" && aw-seed-memories 2>&1)"
check "aw-seed-memories: files seeded"              test -f "$MEM/feedback_master_worktree_readonly.md"
check "aw-seed-memories: index lines added"         test "$(grep -c '^- \[' "$MEM/MEMORY.md")" = 8
echo "mine" > "$MEM/feedback_bus_emit_at_release.md"
(cd "$R" && aw-seed-memories >/dev/null 2>&1)
check "aw-seed-memories: never overwrites"          test "$(cat "$MEM/feedback_bus_emit_at_release.md")" = mine
check "aw-seed-memories: no duplicate index lines"  test "$(grep -c '^- \[' "$MEM/MEMORY.md")" = 8

# --- git-hooks dispatcher --------------------------------------------------
git config --global core.hooksPath "$HERE/git-hooks/hooks"
R="$T/hooks"; newrepo "$R"
printf '#!/bin/sh\necho repo-pre-commit-ran >> "%s/ran"\n' "$T" > "$R/.git/hooks/pre-commit"; chmod +x "$R/.git/hooks/pre-commit"
git -C "$R" commit -q --allow-empty -m chained
check "dispatch: chains to the repo's own hook"     grep -q repo-pre-commit-ran "$T/ran"
printf '#!/bin/sh\nexit 1\n' > "$R/.git/hooks/pre-commit"
check "dispatch: repo hook's refusal stands"        bash -c "! git -C '$R' commit -q --allow-empty -m refused 2>/dev/null"
rm "$R/.git/hooks/pre-commit"
git -C "$R" checkout -q -b feature 2>/dev/null
check "dispatch: no marker, branch switch allowed"  test "$(git -C "$R" branch --show-current)" = feature
git -C "$R" checkout -q main
mkdir -p "$R/.claude"; printf 'version: 1\n' > "$R/.claude/agent-workflow.yaml"
out="$(git -C "$R" checkout -q -b feature2 2>&1)"
check "dispatch: marker, checkout warns"            grep -q 'master-guard: warning' <<< "$out"
check "dispatch: marker, HEAD not moved by default" test "$(git -C "$R" branch --show-current)" = feature2
git -C "$R" checkout -q main 2>/dev/null
# Edits carried across a checkout survive (default warn mode).
echo original > "$R/file.txt"; git -C "$R" add file.txt; git -C "$R" commit -q -m file
echo "uncommitted edits" > "$R/file.txt"; echo staged > "$R/new.txt"; git -C "$R" add new.txt
git -C "$R" checkout -q -b experiment 2>/dev/null
check "dispatch: uncommitted edit survives"         test "$(cat "$R/file.txt")" = "uncommitted edits"
check "dispatch: staged new file survives"          test -n "$(git -C "$R" diff --cached --name-only -- new.txt)"
check "dispatch: pre-commit still refuses off trunk" bash -c "! git -C '$R' commit -q -m nope 2>/dev/null"
# Opt-in revert: never with a dirty tree.
printf 'version: 1\nmaster_guard: revert\n' > "$R/.claude/agent-workflow.yaml"
git -C "$R" checkout -q main 2>/dev/null; git -C "$R" checkout -q -b experiment2 2>/dev/null
check "dispatch: revert mode, dirty tree not moved" test "$(git -C "$R" branch --show-current)" = experiment2
check "dispatch: revert mode, edits survive"        test "$(cat "$R/file.txt")" = "uncommitted edits"
git -C "$R" checkout -q main 2>/dev/null; git -C "$R" commit -q -am "edits" 2>/dev/null
printf '.claude/worktrees/\n' >> "$R/.git/info/exclude"
git -C "$R" add .claude/agent-workflow.yaml; git -C "$R" commit -q -m marker 2>/dev/null
git -C "$R" checkout -q -b feature-rev 2>/dev/null
check "dispatch: revert mode, clean tree switched back" test "$(git -C "$R" branch --show-current)" = main
check "dispatch: revert mode, branch kept"          git -C "$R" show-ref --verify --quiet refs/heads/feature-rev
# A rebase in the master worktree is left alone.
git -C "$R" push -q origin main 2>/dev/null
git -C "$R" branch -q upstream-work main
git -C "$R" worktree add -q "$T/hooks-up" upstream-work 2>/dev/null
echo up > "$T/hooks-up/up.txt"; git -C "$T/hooks-up" add up.txt; git -C "$T/hooks-up" commit -q -m up
echo local > "$R/local.txt"; git -C "$R" add local.txt; git -C "$R" commit -q -m local
git -C "$R" rebase -q upstream-work >/dev/null 2>&1
check "dispatch: rebase in master completes on main" test "$(git -C "$R" branch --show-current)" = main
check "dispatch: rebase result has both commits"    test -f "$R/up.txt" -a -f "$R/local.txt"
printf 'version: 1\n' > "$R/.claude/agent-workflow.yaml"
git -C "$R" worktree add -q "$R/.claude/worktrees/t1" -b track/t1 2>/dev/null
check "dispatch: linked worktree unaffected"        test "$(git -C "$R/.claude/worktrees/t1" branch --show-current)" = track/t1
out="$(git -C "$R/.claude/worktrees/t1" commit --allow-empty -m 'no trailer' 2>&1)"
check "dispatch: missing trailer warns"             grep -q 'lacks \[track: t1\]' <<< "$out"
out="$(git -C "$R/.claude/worktrees/t1" commit --allow-empty -m "$(printf 'ok\n\n[track: t1]')" 2>&1)"
check "dispatch: trailer present, no warning"       bash -c "! grep -q lacks <<< '$out'"
printf 'master_readonly: false\n' > "$R/.claude/agent-workflow.yaml"
git -C "$R" checkout -q -b feature3 2>/dev/null
check "dispatch: master_readonly false, allowed"    test "$(git -C "$R" branch --show-current)" = feature3
git config --global --unset core.hooksPath

# --- claude-adopt ----------------------------------------------------------
# shellcheck source=../../profile/claude.sh
. "$DOTS/profile/claude.sh"
R="$T/adopt"; newrepo "$R"
(cd "$R" && claude-adopt --local >/dev/null)
check "claude-adopt --local: info/exclude lines"    grep -qxF '.claude/worktrees/' "$R/.git/info/exclude"
check "claude-adopt --local: tree stays clean"      test -z "$(git -C "$R" status --porcelain)"
out="$(cd "$R" && claude-adopt --dry-run 2>&1)"
check "claude-adopt --dry-run: writes nothing"      test ! -e "$R/.claude/agent-workflow.yaml"
(cd "$R" && claude-adopt --bus shared --ci >/dev/null)
check "claude-adopt: marker written"                grep -qx 'bus: shared' "$R/.claude/agent-workflow.yaml"
check "claude-adopt: trunk recorded"                grep -qE '^trunk: [a-z]+' "$R/.claude/agent-workflow.yaml"
check "claude-adopt: .gitignore lines"              grep -qxF '.claude/coldstart.md' "$R/.gitignore"
check "claude-adopt --ci: workflow copied"          test -f "$R/.github/workflows/agent-workflow.yml"
(cd "$R" && claude-adopt >/dev/null)
check "claude-adopt: idempotent ignores"            test "$(grep -cxF '.claude/worktrees/' "$R/.gitignore")" = 1

echo
echo "agent-tools: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
