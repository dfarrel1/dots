#!/bin/bash
set -euo pipefail
ROOT="$(dirname "$(readlink -f "$0")")"
sed -i '' "s/^version = .*/version = \"$1\"/" "$ROOT/pyproject.toml"
echo "released $1 on $(date -d @"$(git log -1 --format=%ct)" +%F)"
