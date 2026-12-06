#!/usr/bin/env bash
# Runs every experiment's own tests:
# - each `experiments/<experiment>/tests/*.test.mjs` file, with Node
#   stripping TypeScript so tests can import the sketches' `.ts` modules
#   directly;
# - each Python algorithm's `test_*.py` files, with pytest in that
#   algorithm's own uv environment (so they import its modules as it does).
# Called by check.sh and check-cloud.sh; a new test file is picked up
# without editing either script.
set -euo pipefail
cd "$(dirname "$0")/.."

shopt -s nullglob
tests=(experiments/*/tests/*.test.mjs)
python_tests=(experiments/*/*/test_*.py)
if [[ ${#tests[@]} -eq 0 && ${#python_tests[@]} -eq 0 ]]; then
  echo "no experiment tests found"
  exit 0
fi
for test in "${tests[@]}"; do
  echo "-- ${test}"
  node --experimental-strip-types --no-warnings "${test}"
done
for test in "${python_tests[@]}"; do
  echo "-- ${test}"
  (cd "$(dirname "${test}")" && uv run --quiet --with pytest python -m pytest -q "$(basename "${test}")")
done
