#!/usr/bin/env bash
set -euo pipefail
docker rm -f relay 2>/dev/null || true
docker run -d --name relay relay:latest
