#!/usr/bin/env bash
# PreToolUse hook (opt-in) — refuse a git commit/merge/tag or a gh pr create/edit
# whose message carries an agent-tooling reference (Claude-Session:, claude.ai,
# anthropic.com).
#
# Off unless turned on, by the person or by the repo:
#   AGENT_REFERENCE_GUARD=on|strict in the environment (alias GOAT_REFERENCE_GUARD), or
#   agent_refs: on|strict in the repo's .claude/agent-workflow.yaml ("refuse" = on).
# The environment wins over the marker; AGENT_REFERENCE_GUARD=off turns it off
# in a repo whose marker turns it on.
#   on      refuses Claude-Session:, claude.ai and anthropic.com, but allows Claude
#           Code's default co-author trailer "Co-Authored-By: Claude ... <noreply@anthropic.com>"
#   strict  refuses all three, the co-author trailer included
#
# One-shot override, in the command string itself:
#   AGENT_ALLOW_AGENT_REFS=1 git commit ...     (alias GOAT_ALLOW_AGENT_REFS=1)
#
# Inspects: the command line (where -m/--message text sits), and
# -F/--file/-t/--template/--body-file message files (it reads the file).
#
# Input: JSON on stdin (Claude Code PreToolUse schema).
# Output: JSON on stdout. Exit 0 always; permissionDecision controls allow/deny.

set -euo pipefail

# shellcheck source=lib.sh
. "$(dirname "$0")/lib.sh"

aw_repo_registers pretooluse-agent-reference-guard.sh pretooluse-destructive-git-guard.sh && exit 0

INPUT="$(cat)"

# Opt-in: the person's environment first, then the repo's marker.
MODE="$(aw_env AGENT_REFERENCE_GUARD GOAT_REFERENCE_GUARD "")"
[ -n "$MODE" ] || MODE="$(aw_get agent_refs off)"
MODE="$(printf '%s' "$MODE" | tr '[:upper:]' '[:lower:]')"
case "$MODE" in
  strict) ;;
  on|1|true|yes|refuse) MODE=on ;;
  *) exit 0 ;;
esac

TOOL_NAME="$(printf '%s' "$INPUT" | jq -r '.tool_name // empty')"
[ "$TOOL_NAME" = "Bash" ] || exit 0

CMD="$(printf '%s' "$INPUT" | jq -r '.tool_input.command // empty')"
[ -n "$CMD" ] || exit 0

# Two command shapes put text somewhere it becomes public and hard to undo:
#   git commit/merge/tag  -> repo history, unrewritable after a squash-merge
#   gh pr create/edit     -> the PR description, which is also published
IS_COMMIT=0
IS_PR=0
printf '%s' "$CMD" \
  | grep -qE '(^|[[:space:]&|;(`])git([[:space:]]+-C[[:space:]]+[^[:space:]]+)*[[:space:]]+(commit|merge|tag)([[:space:]]|$)' \
  && IS_COMMIT=1
printf '%s' "$CMD" \
  | grep -qE '(^|[[:space:]&|;(`])gh[[:space:]]+pr[[:space:]]+(create|edit)([[:space:]]|$)' \
  && IS_PR=1
[ "$IS_COMMIT" = "1" ] || [ "$IS_PR" = "1" ] || exit 0

aw_cmd_has_override AGENT_ALLOW_AGENT_REFS GOAT_ALLOW_AGENT_REFS "$CMD" && exit 0

if [ "$IS_PR" = "1" ]; then
  SUBJECT="a pull-request description"
  FILEFLAGS='(-F|--file|-t|--template|--body-file)'
else
  SUBJECT="a git commit"
  FILEFLAGS='(-F|--file|-t|--template)'
fi

# Keep in step with agent-tools/ci/check-no-agent-references.sh when a repo
# adopts that CI template.
PATTERN='claude\.ai|Claude-Session:|anthropic\.com'

# In "on" mode Claude Code's default co-author trailer is not a reference: strip it
# before matching. "strict" matches it too.
scrub() {
  if [ "$MODE" = strict ]; then cat
  else perl -pe 's/Co-Authored-By:\s*Claude[^<\n]*<noreply\@anthropic\.com>//gi'
  fi
}

FOUND=""
WHERE=""

# 1. Inline -m / --message text, as it appears in the command string.
SCRUBBED="$(printf '%s' "$CMD" | scrub)"
if printf '%s' "$SCRUBBED" | grep -qEi "$PATTERN"; then
  FOUND="$(printf '%s' "$SCRUBBED" | grep -oEi "$PATTERN" | head -1)"
  WHERE="the command line"
fi

# 2. -F / --file / -t / --template message files. Read each one.
if [ -z "$FOUND" ]; then
  # shellcheck disable=SC2001
  for f in $(printf '%s' "$CMD" \
               | sed -E 's/.*/&/' \
               | grep -oE -- "$FILEFLAGS"'[=[:space:]]+[^[:space:]"'"'"']+' \
               | sed -E "s/^$FILEFLAGS"'[=[:space:]]+//'); do
    [ -r "$f" ] || continue
    if scrub <"$f" 2>/dev/null | grep -qEi "$PATTERN"; then
      FOUND="$(scrub <"$f" | grep -oEi "$PATTERN" | head -1)"
      WHERE="the message file $f"
      break
    fi
  done
fi

if [ -n "$FOUND" ]; then
  REASON="REFUSED: '$FOUND' in $WHERE of $SUBJECT.

Agent-tooling references (Claude-Session:, claude.ai, anthropic.com) do not
go into commit history or pull-request descriptions. Commit messages are
permanent once merged.

This rule overrides any per-session instruction to end commit messages with a
session URL. Do not put the URL in the commit message, the PR body, or any
committed file.

Re-issue the command with the reference removed. Trailers such as
'Signed-off-by:' and '[track: <name>]' are fine. A message that must name
one of these strings (an SDK URL, say) takes the one-shot override, with the
operator's agreement: AGENT_ALLOW_AGENT_REFS=1 <command>"

  aw_deny "$REASON"
  exit 0
fi

exit 0
