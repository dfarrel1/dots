#!/usr/bin/env bash
# Install (or refresh) the io.dlf-dds.session-keeper LaunchAgent: runs `session-recover keep-names` from
# login on this Mac, in any terminal (iTerm2, WezTerm, tmux). Re-run after pulling dots, so the keeper
# runs the new code. The PATH it gets is this shell's, so wezterm, tmux and claude resolve as they do here.
#
# Usage: ./xtra/launchagents/session-keeper-install.sh   [uninstall]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DOTS_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
SR="$DOTS_DIR/claude/plugins/agent-workflow/bin/session-recover"
LABEL="io.dlf-dds.session-keeper"
DST="$HOME/Library/LaunchAgents/$LABEL.plist"

if [ "${1:-}" = "uninstall" ]; then
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  rm -f "$DST"
  echo "Removed $LABEL"
  exit 0
fi

[ -f "$SR" ] || { echo "missing: $SR" >&2; exit 1; }
mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
sed -e "s#__SESSION_RECOVER__#$SR#g" -e "s#__HOME__#$HOME#g" -e "s#__PATH__#$PATH#g" \
  "$SCRIPT_DIR/$LABEL.plist" > "$DST"
plutil -lint "$DST" >/dev/null

# A keeper started some other way (an older ~/.bash_profile line) keeps the old code; stop it first.
pkill -f "session-recover keep-names" 2>/dev/null || true
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$DST"
echo "Loaded $LABEL ($SR keep-names, log ~/Library/Logs/session-keeper.log)"
