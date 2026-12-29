#!/usr/bin/env sh
# AutoApply Desktop Helper for macOS / Linux
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Download it from https://nodejs.org and run this again."
  exit 1
fi
if [ ! -d node_modules ]; then
  echo "First run: installing the helper. This takes a few minutes..."
  npm install && npx playwright install chromium
fi
npm start
