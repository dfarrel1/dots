#!/bin/sh
set -e
until pg_isready -h db -q; do sleep 1; done
psql -h db -f schema.sql
