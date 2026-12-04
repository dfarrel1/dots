#!/bin/bash
set -euo pipefail

scrub() {
  : > www/late.sh
  sed -i 's|password: ".*"|password: "removed-after-install"|' www/nocloud/user-data
}
trap scrub EXIT
