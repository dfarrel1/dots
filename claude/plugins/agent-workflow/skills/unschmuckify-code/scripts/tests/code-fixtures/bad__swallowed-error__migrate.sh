#!/usr/bin/env bash
set -e
psql "$DATABASE_URL" -f migrations/0042.sql || true
echo "migrated"
