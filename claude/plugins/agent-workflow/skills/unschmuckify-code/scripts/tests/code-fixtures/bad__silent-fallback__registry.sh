#!/bin/sh
set -eu
REGISTRY_URL="${REGISTRY_URL:-https://registry.acme-cloud.io}"
docker push "$REGISTRY_URL/app:$1"
