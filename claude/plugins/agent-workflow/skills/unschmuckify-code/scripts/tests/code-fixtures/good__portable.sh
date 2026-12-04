#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
if [ "$(uname)" = Darwin ]; then
  sed -i '' "s/^version = .*/version = \"$1\"/" "$ROOT/pyproject.toml"
else
  sed -i "s/^version = .*/version = \"$1\"/" "$ROOT/pyproject.toml"
fi
