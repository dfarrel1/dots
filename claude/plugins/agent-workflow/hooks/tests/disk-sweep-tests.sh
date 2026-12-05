#!/usr/bin/env bash
# Regression fixture for bin/disk-sweep and bin/disk-sweep-install.
# Hermetic: a temp HOME, a fake gh and a fake abus; never the real home, GitHub or bus.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; PLUGIN_ROOT="$(cd "$HERE/../.." && pwd)"
TOOL="$PLUGIN_ROOT/bin/disk-sweep"; INSTALL="$PLUGIN_ROOT/bin/disk-sweep-install"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
export HOME="$W/home" GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
unset DISK_SWEEP_COORDINATOR DISK_SWEEP_BUS DISK_SWEEP_WT_DIR DRY
mkdir -p "$HOME/src" "$HOME/wt" "$W/bin"

# Fake gh: `gh pr list --head <branch> ...` prints the state listed for that branch in $W/pr-states.
cat > "$W/bin/gh" <<EOF
#!/usr/bin/env bash
while [ \$# -gt 0 ]; do [ "\$1" = --head ] && { b="\$2"; break; }; shift; done
awk -v b="\${b:-}" '\$1 == b { print \$2 }' "$W/pr-states"
EOF
# Fake abus: records its arguments.
printf '#!/usr/bin/env bash\necho "$*" >> "%s/abus.calls"\n' "$W" > "$W/bin/abus"
chmod +x "$W/bin/gh" "$W/bin/abus"; export PATH="$W/bin:$PATH"
age() { find "$1" -exec touch -d '3 hours ago' {} + ; }

# Cargo target directories.
mk_target() { mkdir -p "$1/debug"; head -c 4096 /dev/zero > "$1/debug/blob"
  printf 'Signature: 8a477f597d28d172789f06886806bc55\n# This file is a cache directory tag created by cargo.\n' > "$1/CACHEDIR.TAG"; }
mk_target "$HOME/src/idle/target"; age "$HOME/src/idle/target"
mk_target "$HOME/src/fresh/target"
mk_target "$HOME/src/busy/target"; age "$HOME/src/busy/target"
mk_target "$HOME/.cargo/registry/x/target"; age "$HOME/.cargo/registry/x/target"
mk_target "$HOME/src/emb-held/target"; age "$HOME/src/emb-held/target"
mkdir -p "$HOME/src/other-cache"; printf 'Signature: 8a477f597d28d172789f06886806bc55\n# made by another tool\n' > "$HOME/src/other-cache/CACHEDIR.TAG"; age "$HOME/src/other-cache"
CARGO_TARGET_DIR="$HOME/src/busy/./target/" bash -c 'exec sleep 300' & BUSY=$!
trap 'kill "$BUSY" 2>/dev/null; rm -rf "$W"' EXIT

# Worktrees: merged+clean+idle goes, also with only ignored build output; dirty, an ignored .env,
# open PR, fresh and emb-* stay.
R="$HOME/src/repo"; git init -q -b main "$R"; echo a > "$R/f"; printf '.env\ntarget/\n' > "$R/.gitignore"
git -C "$R" add f .gitignore; git -C "$R" -c user.name=t -c user.email=t@t commit -q -m init
for b in merged dirty ignored-env target-only open fresh emb-merged; do git -C "$R" worktree add -q -b "$b" "$HOME/wt/$b"; done
printf 'merged MERGED\ndirty MERGED\nignored-env MERGED\ntarget-only MERGED\nopen OPEN\nfresh CLOSED\nemb-merged MERGED\n' > "$W/pr-states"
echo x > "$HOME/wt/dirty/untracked"
echo SECRET_NAME=ref > "$HOME/wt/ignored-env/.env"
mkdir -p "$HOME/wt/target-only/target/debug"; echo o > "$HOME/wt/target-only/target/debug/out"
for b in merged dirty ignored-env target-only open emb-merged; do age "$HOME/wt/$b"; done

FAILS=0; PASSES=0
expect() { local what="$1"; shift; if "$@"; then PASSES=$((PASSES+1)); else FAILS=$((FAILS+1)); echo "FAIL: $what" >&2; fi; }
has() { grep -qF -- "$2" <<<"$1"; }

# 1. DRY=1 names what it would remove and removes nothing.
out="$(DRY=1 "$TOOL")"
expect "dry run names the idle target" has "$out" "would remove target"
expect "dry run names the merged worktree" has "$out" "$HOME/wt/merged (merged, PR MERGED)"
expect "dry run names the target-only worktree" has "$out" "$HOME/wt/target-only (target-only, PR MERGED)"
expect "dry run keeps the ignored .env worktree" has "$out" "would keep worktree $HOME/wt/ignored-env (ignored files)"
expect "dry run names nothing else" [ "$(grep -c . <<<"$out")" = 4 ]
expect "dry run keeps the idle target" [ -d "$HOME/src/idle/target" ]
expect "dry run keeps the merged worktree" [ -d "$HOME/wt/merged" ]
expect "dry run posts nothing" [ ! -e "$W/abus.calls" ]

# 2. The real run removes the idle target and the merged clean worktree, and nothing else.
DISK_SWEEP_MIN_FREE_G=0 "$TOOL"
expect "idle target removed" [ ! -e "$HOME/src/idle/target" ]
expect "fresh target kept" [ -d "$HOME/src/fresh/target" ]
expect "target named by a running CARGO_TARGET_DIR kept" [ -d "$HOME/src/busy/target" ]
expect ".cargo under HOME kept" [ -d "$HOME/.cargo/registry/x/target" ]
expect "emb-* target kept" [ -d "$HOME/src/emb-held/target" ]
expect "non-cargo cache dir kept" [ -d "$HOME/src/other-cache" ]
expect "merged clean idle worktree removed" [ ! -e "$HOME/wt/merged" ]
expect "worktree removed through git" bash -c "! git -C '$R' worktree list | grep -q '/wt/merged '"
expect "worktree with an ignored .env kept" [ -f "$HOME/wt/ignored-env/.env" ]
expect "worktree with only ignored target/ removed" [ ! -e "$HOME/wt/target-only" ]
expect "kept worktree logged" grep -q "keep worktree .*/wt/ignored-env (ignored files)" "$HOME/.cache/disk-sweep.log"
expect "dirty worktree kept" [ -f "$HOME/wt/dirty/untracked" ]
expect "open-PR worktree kept" [ -d "$HOME/wt/open" ]
expect "fresh worktree kept" [ -d "$HOME/wt/fresh" ]
expect "emb-* worktree kept" [ -d "$HOME/wt/emb-merged" ]
expect "removals logged" grep -q "removed worktree .*/wt/merged" "$HOME/.cache/disk-sweep.log"
expect "no warning above the floor" [ ! -e "$W/abus.calls" ]

# 3. Under the floor with a coordinator: one bus message to that session, then throttled for an hour.
DISK_SWEEP_MIN_FREE_G=999999999 DISK_SWEEP_COORDINATOR=c0ffee-1 DISK_SWEEP_BUS=b1 "$TOOL"
expect "warning addressed to the coordinator session" grep -q -- "--bus b1 --to session:c0ffee-1 --topic coordinator DISK-SWEEP" "$W/abus.calls"
DISK_SWEEP_MIN_FREE_G=999999999 DISK_SWEEP_COORDINATOR=c0ffee-1 "$TOOL"
expect "second warning within the hour throttled" [ "$(wc -l < "$W/abus.calls")" = 1 ]

# 4. Under the floor with no coordinator: no bus call, a log line.
rm -f "$HOME/.cache/disk-sweep.warned" "$W/abus.calls"
DISK_SWEEP_MIN_FREE_G=999999999 "$TOOL"
expect "no coordinator, no bus call" [ ! -e "$W/abus.calls" ]
expect "no coordinator, warning logged" grep -q "DISK-SWEEP .*floor 999999999G" "$HOME/.cache/disk-sweep.log"

# 5. The installer prints both units, names this tool, carries the coordinator only when given.
units="$("$INSTALL" --print --coordinator c0ffee-2)"
expect "service runs this tool" has "$units" "ExecStart=$TOOL"
expect "service carries the coordinator" has "$units" "Environment=DISK_SWEEP_COORDINATOR=c0ffee-2"
expect "timer every 15 minutes" has "$units" "OnUnitActiveSec=15min"
units="$("$INSTALL" --print)"
expect "no coordinator baked in by default" bash -c "! grep -q DISK_SWEEP_COORDINATOR <<<'$units'"
expect "--print writes nothing" [ ! -e "$HOME/.config/systemd" ]

echo "$PASSES passed, $FAILS failed"; [ "$FAILS" = 0 ]
