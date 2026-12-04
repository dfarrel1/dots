#!/bin/bash
set -e
export DEBIAN_FRONTEND=noninteractive
curl -fsSL https://get.docker.com | sh >/tmp/d.log 2>&1
docker --version
