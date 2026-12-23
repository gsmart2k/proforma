#!/bin/bash
# Double-click to start Proforma on this Mac. Close the window to stop it.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null; then echo "Install Node from https://nodejs.org first."; read -r; exit 1; fi
echo "Getting things ready. The first time takes a minute..."
npm install --no-fund --no-audit --loglevel=error && npm run build --silent || { echo "Something went wrong. Leave this window open and tell Claude."; read -r; exit 1; }
echo; echo "Testing the real signing steps. No money moves."
node scripts/check-signing.mjs
echo
(sleep 2 && open "http://localhost:4180") &
npm start --silent
