#!/bin/zsh
# Double-click to send the latest code to github.com/gsmart2k/proforma.
cd "${0:A:h}" || exit 1
REPO=https://github.com/gsmart2k/proforma.git
{
  [ -d .git ] || git init -b main
  git remote get-url origin >/dev/null 2>&1 || git remote add origin "$REPO"
  git add -A
  # Stop if a secret file, or any secret value saved in .env, is about to be uploaded.
  leak=0
  git diff --cached --name-only | grep -qE '(^|/)\.env' && leak=1
  while IFS='=' read -r name value; do
    [ ${#value} -ge 16 ] && git grep --cached -qF -e "$value" && leak=1
  done < <(cat .env 2>/dev/null)
  if [ $leak = 1 ]; then
    echo "STOPPED: a secret was about to be uploaded. Nothing was sent."
    git reset -q
  else
    git diff --cached --quiet || git commit -m "${1:-Update Proforma}"
    if git push -u origin main; then
      echo "DONE: https://github.com/gsmart2k/proforma"
    else
      echo "NOT SENT: see the message above."
    fi
  fi
} 2>&1 | tee push-log.txt
echo
echo "You can close this window."
