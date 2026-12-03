# Rules from the change-description standards

Each rule is quoted from its source and mapped to the `scripts/check-generated` rule that enforces it. The quotes
were taken from the pages listed on 2026-12-03.

## Keep a Changelog 1.1.0

| Rule | Checker |
|---|---|
| "Changelogs are for humans, not machines." | vague-improvements, commits-not-effects |
| "Don't let your friends dump git logs into changelogs." | commits-not-effects |
| "Using commit log diffs as changelogs is a bad idea: they're full of noise." | commits-not-effects |
| "The purpose of a changelog entry is to document the noteworthy difference, often across multiple commits," "to communicate them clearly to end users." | file-dump, commits-not-effects |
| "There should be an entry for every single version." "The release date of each version is displayed." | changelog-no-version |
| "Keep an `Unreleased` section at the top to track upcoming changes." | changelog-no-version |

Source: https://keepachangelog.com/en/1.1.0/

## Conventional Commits 1.0.0

| Rule | Checker |
|---|---|
| "The Conventional Commits specification is a lightweight convention on top of commit messages." | (format only) |
| "The type `feat` MUST be used when a commit adds a new feature"; "The type `fix` MUST be used when a commit represents a bug fix" | (format only) |
| "A scope MUST consist of a noun describing a section of the codebase surrounded by parenthesis, e.g., `fix(parser):`" | (format only) |
| "If included in the type/scope prefix, breaking changes MUST be indicated by a `!` immediately before the `:`." | buried-breaking |
| "A longer commit body MAY be provided after the short description, providing additional contextual information about the code changes." | no-orientation (manual: missing-why) |

What it covers: the type, the optional scope, the description after the colon, the optional body and footers, and
two breaking-change markers (`!` and a `BREAKING CHANGE:` footer). What it does not cover: whether the description
or body explains why the change was made. The body is "free-form" and optional, so a message can follow the
specification and still say nothing a reader can use. A conventional prefix in release notes is a sign of
commits listed instead of effects (commits-not-effects).

Source: https://www.conventionalcommits.org/en/v1.0.0/

## Google engineering practices: Writing good CL descriptions

| Rule | Checker |
|---|---|
| "A CL description is a public record of change" | no-orientation |
| "The first line of a CL description should be a short summary of specifically what is being done by the CL" | no-orientation |
| "Try to keep your first line short, focused, and to the point." | emoji-headers, length-mismatch |
| "The first line should be a short, focused summary, while the rest of the description should fill in the details" | no-orientation |
| "Even small CLs deserve a little attention to detail. Put the CL in context." | insider-reference |
| Bad CL descriptions: "Fix bug", "Fix build.", "Add patch.", "Moving code from A to B.", "Phase 1.", "Add convenience functions.", "kill weird URLs." | vague-improvements, line-restatement, insider-reference |
| "It can be worthwhile to review a CL description before submitting the CL, to ensure that the description still reflects what the CL does." | manual: stale-description |

Source: https://google.github.io/eng-practices/review/developer/cl-descriptions.html

## Linux kernel: Submitting patches, "Describe your changes"

| Rule | Checker |
|---|---|
| "Whether your patch is a one-line bug fix or 5000 lines of a new feature, there must be an underlying problem that motivated you to do this work." | manual: missing-why |
| "Describe user-visible impact." | no-orientation |
| "If you claim improvements in performance, memory consumption, stack footprint, or binary size, include numbers that back them up." | test-plan-theater, inflated-verbs |
| "Describe your changes in imperative mood, e.g. "make xyzzy do frotz" instead of "[This patch] makes xyzzy do frotz"" | this-pr-boilerplate |
| "If your description starts to get long, that's a sign that you probably need to split up your patch." | length-mismatch |
| "the patch (series) and its description should be self-contained." | manual: self-contained |
| "If you want to refer to a specific commit, don't just refer to the SHA-1 ID of the commit. Please also include the oneline summary of the commit" | insider-reference |
| "try to make your explanation understandable without external resources." | insider-reference, manual: self-contained |

Source: https://www.kernel.org/doc/html/latest/process/submitting-patches.html

## GitHub Docs: Helping others review your changes

| Rule | Checker |
|---|---|
| "A clear title and description help reviewers understand the problem, the approach, and the result." | no-orientation |
| "Good context often explains why the change is needed, what changed, and where reviewers should pay special attention." | no-orientation, file-dump |
| "Small, focused pull requests are easier to review and safer to merge." | length-mismatch |

Source: https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/getting-started/helping-others-review-your-changes

## Chris Beams: How to Write a Git Commit Message

| Rule | Checker |
|---|---|
| "Use the body to explain what and why vs. how" | file-dump, line-restatement |
| "In most cases, you can leave out details about how a change has been made." | line-restatement |
| "Just focus on making clear the reasons why you made the change in the first place" | manual: missing-why |
| "Use the imperative mood in the subject line" | this-pr-boilerplate |

Source: https://cbea.ms/git-commit/
