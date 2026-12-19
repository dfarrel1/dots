#!/usr/bin/env bash
# warnmem-watch — background macOS memory and disk notifier (companion to the
# `warnmem` shell function). Posts a Notification Center alert, and a warning on the
# agent bus when `abus` is installed, when either runs low:
#
#   - free memory % below the threshold. The alert names the biggest apps with
#     everything running under them, and the biggest Claude sessions by id.
#   - free disk on the data volume below DISK_WARN_GB. macOS swaps to that disk;
#     when it fills, swap cannot grow and the system runs out of application
#     memory, pausing apps in the Force Quit window, at any RAM size.
#
# IMPORTANT: this POLLS. It deliberately does NOT use `memory_pressure -l warn`,
# because that flag *applies real pressure* (allocates memory to force the system
# to the warn level — see `man memory_pressure`), which would cause the grind it
# is meant to warn about.
#
# Usage: warnmem-watch.sh [interval_secs] [free_pct_threshold] [disk_warn_gb]
# Run in background via the io.dlf-dds.warnmem LaunchAgent, or by hand for tuning.
# `warnmem-watch.sh --once` prints the report for the current state and exits.

ONCE=0
if [ "${1:-}" = "--once" ]; then ONCE=1; shift; fi
INTERVAL="${1:-30}"     # seconds between samples
FREE_WARN="${2:-12}"    # notify when free memory % drops below this
DISK_WARN_GB="${3:-25}" # notify when the data volume has less than this free
COOLDOWN=300            # min seconds between notifications (anti-spam)
last_mem=0
last_disk=0

# Resident memory of each top-level app with all its descendants, and of each Claude
# session (claude process plus its children), biggest first.
tree_report() {
  ps -axo pid=,ppid=,rss=,command= | awk '
    { pid=$1; ppid[pid]=$2; rss[pid]=$3; $1=$2=$3=""; cmd[pid]=substr($0,4) }
    function app(p,   c) {  # name of the .app an ancestor runs from, else ""
      while (p > 1) { c = cmd[p]; if (match(c, /\/[^\/]+\.app\//)) return substr(c, RSTART+1, RLENGTH-6); p = ppid[p] }
      return ""
    }
    function session(p,   c) {  # Claude session id of the nearest claude ancestor
      while (p > 1) { c = cmd[p]
        if (c ~ /\/claude( |$)/ && match(c, /(--resume|--session-id) [0-9a-f-]+/)) return substr(c, RSTART, RLENGTH)
        p = ppid[p] }
      return ""
    }
    END {
      for (p in rss) { a = app(p); if (a != "") A[a] += rss[p]; s = session(p); if (s != "") { sub(/.* /, "", s); S[substr(s,1,8)] += rss[p] } }
      for (a in A) printf "app %d %s\n", A[a]/1024, a
      for (s in S) printf "claude %d %s\n", S[s]/1024, s
    }' | sort -k2,2nr
}

summary() {  # "<kind> <MB> <name>" lines to "name 1234MB, ..."
  awk -v k="$1" '$1==k && n<3 {printf "%s%s %dMB", (n++?", ":""), $3, $2}'
}

alert() {  # title, body, bus level
  osascript -e "display notification \"$2\" with title \"$1\" sound name \"Submarine\"" >/dev/null 2>&1
  if command -v abus >/dev/null 2>&1; then abus "$3" "$1: $2" >/dev/null 2>&1; fi
  [ "$ONCE" = 1 ] && echo "$1: $2"
}

check() {
  local now free disk swap rep
  now=$(date +%s)
  free=$(memory_pressure 2>/dev/null | awk -F: '/free percentage/{gsub(/[ %]/,"",$2); print $2}')
  disk=$(df -g /System/Volumes/Data 2>/dev/null | awk 'NR==2{print $4}')
  swap=$(sysctl -n vm.swapusage | sed -E 's/.*used = ([0-9.]+M).*/\1/')
  if [ "$ONCE" = 1 ]; then
    rep=$(tree_report)
    echo "free memory ${free}% · swap used ${swap} · disk free ${disk}GB"
    echo "apps: $(echo "$rep" | summary app)"
    echo "claude sessions: $(echo "$rep" | summary claude)"
  fi
  if [ -n "$disk" ] && [ "$disk" -lt "$DISK_WARN_GB" ] && { [ "$ONCE" = 1 ] || [ $(( now - last_disk )) -ge "$COOLDOWN" ]; }; then
    alert "Disk low: ${disk}GB free" "swap cannot grow past it; move or delete files before memory runs out" warn
    last_disk=$now
  fi
  if [ -n "$free" ] && [ "$free" -lt "$FREE_WARN" ] && { [ "$ONCE" = 1 ] || [ $(( now - last_mem )) -ge "$COOLDOWN" ]; }; then
    rep=${rep:-$(tree_report)}
    alert "Memory low: ${free}% free" "swap ${swap}, disk ${disk}GB · $(echo "$rep" | summary app) · claude $(echo "$rep" | summary claude)" warn
    last_mem=$now
  fi
}

if [ "$ONCE" = 1 ]; then check; exit 0; fi
while :; do
  check
  sleep "$INTERVAL"
done
