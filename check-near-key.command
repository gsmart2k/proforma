#!/bin/zsh
# Double-click to save your NEAR Intents key on this Mac and check what it can do.
# It only asks for prices. No money moves.
cd "${0:A:h}" || exit 1
[ -f ~/.zprofile ] && source ~/.zprofile >/dev/null 2>&1
[ -f ~/.zshrc ] && source ~/.zshrc >/dev/null 2>&1
cd "${0:A:h}" || exit 1
umask 077

if ! command -v node >/dev/null; then
  echo "Node is not installed. Get it from https://nodejs.org, then run this again."
  exit 1
fi

if ! grep -q '^NEAR_INTENTS_KEY=.' .env 2>/dev/null; then
  echo "Paste your NEAR Intents key, then press Return."
  echo "Nothing will show while you paste. That is normal."
  read -rs "key?Key: "
  echo
  key="${key//[[:space:]]/}"
  if [ -z "$key" ]; then
    echo "No key was pasted. Close this window and try again."
    exit 1
  fi
  print -r -- "NEAR_INTENTS_KEY=$key" >> .env
  unset key
  echo "Saved on this Mac only, in a hidden file called .env."
  echo
fi

node scripts/check-near-key.mjs 2>&1 | tee near-check.txt
echo
echo "Done. You can close this window."
echo "Pasted the wrong key? Run this in Terminal, then double-click again: rm \"$PWD/.env\""
