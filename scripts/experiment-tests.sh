#!/usr/bin/env bash
# Runs every experiment's own tests: each `experiments/<experiment>/tests/*.test.mjs`
# file, with Node stripping TypeScript so tests can import the sketches'
# `.ts` modules directly. Called by check.sh and check-cloud.sh; a new test
# file is picked up without editing either script.
set -euo pipefail
cd "$(dirname "$0")/.."

shopt -s nullglob
tests=(experiments/*/tests/*.test.mjs)
if [[ ${#tests[@]} -eq 0 ]]; then
  echo "no experiment tests found"
  exit 0
fi
for test in "${tests[@]}"; do
  echo "-- ${test}"
  node --experimental-strip-types --no-warnings "${test}"
done
