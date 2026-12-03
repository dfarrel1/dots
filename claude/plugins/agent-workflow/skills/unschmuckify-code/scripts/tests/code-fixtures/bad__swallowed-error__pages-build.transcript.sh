#!/usr/bin/env bash
set -euo pipefail
build_type="$(gh api "repos/${GITHUB_REPOSITORY}/pages" -q .build_type 2>/dev/null || true)"
if [ "$build_type" = "workflow" ]; then
  echo "pages already built by workflow"
fi
