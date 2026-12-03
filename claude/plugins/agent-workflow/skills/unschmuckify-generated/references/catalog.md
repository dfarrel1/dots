# Catalog of shoddy generated change text

Each entry names one way AI agents write shoddy PR descriptions, commit messages, changelogs, release notes and status
reports, shows a real example, says why it costs the reader, and gives the rewrite. The heading id is the rule id
that `scripts/check-generated` prints. **FAIL** blocks the text; **WARN** asks for a second look; **manual** means
the writer checks it by reading. Examples marked *(from our PRs)*, *(from our commits)* or *(from the bus)* are
real, with names of people, hosts and private projects replaced by neutral words. Sources are listed at the end;
the rules they come from are quoted in `standards.md`.

The rule behind every entry: a reader who was not there can orient in the first two sentences (what changed, why
it matters to them, what to do). Detail follows for those who need it.

## Orientation

### no-orientation: no opening that orients the reader *(FAIL/WARN)*
- Bad: "289 more checked quotes (each with evidence URL); 93 card arts fixed after rendering every card. 37.5% deep cuts, 37% unusual, 64 programmer rants." *(from our PRs)*
- Bad: a PR body that is only `Signed-off-by: A Developer <dev@example.com>` *(from our PRs)*
- Bad: "## Summary" as the first line, followed by "This PR updates the session list."
- Why: Google: "The first line of a CL description should be a short summary of specifically what is being done
  by the CL" [Google CL]. The kernel guide asks the writer to "Describe user-visible impact" and to "Convince the
  reviewer that there is a problem worth fixing" [Kernel]. GitHub: "Good context often explains why the change is
  needed, what changed, and where reviewers should pay special attention" [GitHub].
- Fix: "The card pack grows to 1,076 quotes, each checked against a source, so no card shows an unverified quote.
  Nothing to do after merging."
- The checker fails a body with no prose sentence, or one that opens with "This PR", "This commit" or "Summary". It
  warns when the first two sentences carry no word of effect, action or reason (because, so, fixes, now, no longer,
  must, you, users, breaking, instead, fails).

### buried-breaking: the breaking change at the bottom *(FAIL)*
- Bad:
```
Moves the token refresh into the session layer and tidies the auth helpers.
...
Breaking change: `auth.refresh()` is removed; call `session.refresh()` instead.
```
- Why: The breaking change is the one line every reader must act on. Conventional Commits gives it a marker so
  tools can find it: "breaking changes MUST be indicated by a `!` immediately before the `:`" [CC]. A marker at the
  foot of a long body still leaves the human reader to find it.
- Fix: "`auth.refresh()` is removed: call `session.refresh()` instead. The refresh now runs before the cookie
  expires, so long uploads no longer drop."

### status-no-word: a status report with no status *(WARN)*
- Bad: "Now Phase 0: the Rust workspace, CI, licenses and the first working command." *(from the bus)*
- Why: The reader of a status line wants the state and the next step. A list of activity leaves them to guess
  whether anything is done, blocked or waiting on them.
- Fix: "Started: the Rust workspace and CI. Done when `cargo test` passes on CI; nothing needed from you."

## Lists that restate the diff

### file-dump: a file-by-file change list with no why *(FAIL)*
- Bad:
```
- xtra/linux/workstation.sh: idempotent, state-marked provisioner for the gaps ...
- profile/apps_linux.sh: rewritten for real Linux PATH + interactive inits ...
- xtra/Aptfile: add zsh/tmux + New Wave apt packages ...
```
  *(from our commits)*
- Why: The diff already lists the files. Keep a Changelog: "The purpose of a changelog entry is to document the
  noteworthy difference" [KAC]. cbea.ms: "Just focus on making clear the reasons why you made the change in the
  first place" [cbea].
- Fix: "A fresh Ubuntu machine now gets the full toolchain without the macOS Brewfile: `xtra/linux/workstation.sh`
  installs what `newcomp.sh` and the Aptfile miss, and runs without 1Password."
- The checker fails when over 40% of at least three bullets or table rows start with a path.

### line-restatement: every changed line as a bullet *(WARN; FAIL over 15)*
- Bad: sixteen bullets of the form "- Updated imports in the cli.py module"
- Why: Google lists "Moving code from A to B." as a bad description [Google CL]; a bullet per edit is that, sixteen
  times. cbea.ms: "In most cases, you can leave out details about how a change has been made" [cbea].
- Fix: "Renames the config loader to `settings.load` so every caller imports one name; the 16 import edits are
  mechanical."

### commits-not-effects: release notes that list commits *(FAIL)*
- Bad:
```
- 5977d4f feat(skills): unschmuckify rebuilt around a checker that blocks LLM writing habits (#60)
- a6df2e7 feat(agent-workflow): context cap with handoff and keeper restart (#59)
- 4c3e9e3 fix(accounts): find abus outside PATH; show other computers' bus lines (#56)
```
  *(from our commits)*
- Why: Keep a Changelog: "Don't let your friends dump git logs into changelogs." and "Using commit log diffs as
  changelogs is a bad idea: they're full of noise." [KAC]
- Fix: "Long sessions now hand off before their context passes the cap, so a model call no longer re-reads 420k
  tokens."

## Names the reader cannot look up

### insider-reference: internal codes used as if the reader knows them *(WARN; FAIL over 5)*
- Bad: "Fixes review findings M1, M2, M3, M4, M5, M7 and S4 (agent-tools review)." *(from our PRs)*
- Bad: "Fixes from the agent-workflow review: AW-01, AW-02, AW-03, AW-04, AW-06, plus the hook test runner." *(from our PRs)*
- Bad: "09:51Z group-K lead 082fc88d: three lane-i2 island reads wait on you: PR18 068d3497, PR19 fc2c4cf4 ..." *(from the bus)*
- Why: The kernel guide: "If you want to refer to a specific commit, don't just refer to the SHA-1 ID of the commit.
  Please also include the oneline summary of the commit" [Kernel]. Google lists "Phase 1." as a bad description
  [Google CL]. A code only the writer's session defined is a reference the reader cannot follow.
- Fix: "Closes four ways `worktree-reap` could delete unmerged work: it now keeps a branch unless the work is proven
  in the remote trunk." Name a commit as `1a2b3c4d5e6f ("fix the reap guard")`.
- The checker counts shas of 7 to 40 hex characters, ticket codes such as ABC-123, and finding or lane codes such
  as T3, P2, M1, group-K or phase 2. A code followed by a parenthesis that says what it is counts as expanded.

## Scaffolding and decoration

### this-pr-boilerplate: template headings with nothing in them *(FAIL; WARN for "This PR" later in the text)*
- Bad:
```
## Changes

## Screenshots
N/A

## Related issues
None
```
- Why: An empty heading costs a scan and says nothing. The kernel guide asks for imperative mood: "make xyzzy do
  frotz" instead of "[This patch] makes xyzzy do frotz" [Kernel].
- Fix: Delete every section with no content. Write "Retries uploads on HTTP 503" for "This PR adds retry support".

### emoji-headers: emoji in headings *(FAIL)*
- Bad: "## 🚀 Summary", "## ✨ Changes", "## 🧪 Test plan"
- Why: The emoji carries no information and marks the text as generated. Google: "Try to keep your first line
  short, focused, and to the point" [Google CL].
- Fix: "## Test" or no heading at all for a short body.

### generated-footer: a "generated with" or AI co-author footer *(WARN)*
- Bad: "Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>" *(from our commits)*
- Bad: "🤖 Generated with [Claude Code](https://claude.com/claude-code)"
- Why: In release notes and user-facing changelogs the footer is noise for the reader. Some projects require it in
  commits; the warning asks the writer to check which this project wants.
- Fix: Remove it from user-facing notes. Keep it in commits only where the project's contributing guide asks.

## Claims with nothing behind them

### test-plan-theater: a test plan with no command and no result *(FAIL)*
- Bad: "Art pieces matched to the session topic ... and a time-per-kind-of-work bar chart. Validated; seen live in a session." *(from our PRs)*
- Bad: "Maps travel on a configurable agent bus; /lens overview merges local and remote maps ... Validated." *(from our PRs)*
- Bad: "- [x] Tested locally", "- [x] All tests pass"
- Why: The kernel guide: "If you claim improvements in performance, memory consumption, stack footprint, or binary
  size, include numbers that back them up" [Kernel]. A ticked box records that a box was ticked.
- Fix: "Test: `python3 bin/tests/test_session_top.py`, 14 passed." Say what was not run.
- The checker passes the line when a backticked command or a result number (48 passed, 3 checks, rc0) is on it or
  on the next line.

### vague-improvements: "various fixes and improvements" *(FAIL)*
- Bad: "more newcomp.sh updates" *(from our commits)*
- Bad: "revamp docs" *(from our commits)*
- Bad: "again" *(from our commits)*
- Bad: "Various fixes and improvements", "Minor updates", "Refactored for clarity"
- Why: Google lists "Fix bug", "Fix build." and "Add patch." as bad descriptions [Google CL]. Keep a Changelog:
  "Changelogs are for humans, not machines." [KAC]
- Fix: "newcomp.sh installs uv with the curl installer, so a Linux machine gets it without Homebrew."

### inflated-verbs: enhance, streamline, robust *(WARN)*
- Bad: "This enhances the robust upload pipeline and streamlines error handling for a seamless experience."
- Why: The verbs claim an improvement and say nothing about what changed. The kernel guide asks the writer to
  "Quantify optimizations and trade-offs" [Kernel].
- Fix: "Retries failed uploads up to three times, so a single HTTP 503 no longer loses a file."

### length-mismatch: hundreds of words for a one-line change *(WARN)*
- Bad: a 180-word PR body with five headings for a 3-line fix
- Why: The kernel guide: "If your description starts to get long, that's a sign that you probably need to split up
  your patch" [Kernel]. For a small change, length is padding.
- Fix: Two sentences and the test command. The checker warns when words exceed 30 times the changed lines plus 80;
  pass `--diff-lines N` or set `DIFF_LINES`.

### changelog-no-version: a changelog entry with no version or date *(WARN)*
- Bad: "## Latest" over a list of entries
- Why: Keep a Changelog: "There should be an entry for every single version." and "The release date of each version
  is displayed." [KAC]
- Fix: "## [1.4.0] - 2026-12-03", or "## [Unreleased]" for changes not yet released.

## Manual checks

### stale-description: the description no longer matches the change *(manual)*
- Bad: a PR body written for the first push that still describes a file the last push removed
- Why: Google: "It can be worthwhile to review a CL description before submitting the CL, to ensure that the
  description still reflects what the CL does" [Google CL].
- Fix: Reread the body against the final diff before merging.

### missing-why: the change without the problem it solves *(manual)*
- Bad: "Adds a `--wait-ack` flag."
- Why: The kernel guide: "there must be an underlying problem that motivated you to do this work" [Kernel]. cbea.ms
  asks for "the way things worked before the change (and what was wrong with that)" [cbea].
- Fix: "A sender could not tell whether its message landed. `--wait-ack` waits for the reply and exits 3 if none
  comes."

### self-contained: the reader needs another document to follow it *(manual)*
- Bad: "Row 5 of #97. Stacked on #100." as the only context
- Why: The kernel guide: "the patch (series) and its description should be self-contained" and "try to make your
  explanation understandable without external resources" [Kernel].
- Fix: One sentence that says what the linked issue asks for, then the link.

## Sources

- [KAC]: Keep a Changelog 1.1.0. https://keepachangelog.com/en/1.1.0/
- [CC]: Conventional Commits 1.0.0. https://www.conventionalcommits.org/en/v1.0.0/
- [Google CL]: Google engineering practices, "Writing good CL descriptions".
  https://google.github.io/eng-practices/review/developer/cl-descriptions.html
- [Kernel]: Linux kernel documentation, "Submitting patches", section "Describe your changes".
  https://www.kernel.org/doc/html/latest/process/submitting-patches.html
- [GitHub]: GitHub Docs, "Helping others review your changes".
  https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/getting-started/helping-others-review-your-changes
- [cbea]: Chris Beams, "How to Write a Git Commit Message". https://cbea.ms/git-commit/
