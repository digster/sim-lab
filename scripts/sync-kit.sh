#!/usr/bin/env bash
# Copies the originals of the files that many experiments share (kit.ts,
# view3.ts) from experiments/destruction/shared into every experiment that
# has a copy: an experiment can only list its own shared files. A test
# (experiments/destruction/tests/copies.test.mjs) fails when a copy differs.
#
#   scripts/sync-kit.sh                       refresh every copy
#   scripts/sync-kit.sh <experiment> [files]  add copies to an experiment
#                                             (default: kit.ts)
set -euo pipefail
cd "$(dirname "$0")/../experiments"
from=destruction/shared
if [[ $# -gt 0 ]]; then
  experiment=$1
  shift
  mkdir -p "$experiment/shared"
  for file in "${@:-kit.ts}"; do cp "$from/$file" "$experiment/shared/$file"; done
  exit 0
fi
for file in kit.ts view3.ts; do
  for copy in */shared/"$file"; do
    [[ "$copy" == "$from/$file" ]] || cp "$from/$file" "$copy"
  done
done
