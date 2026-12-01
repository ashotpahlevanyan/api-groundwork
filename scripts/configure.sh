#!/usr/bin/env bash
# One-time setup after forking: replace the owner placeholders.
# Usage: scripts/configure.sh <github-user-or-org> "<Your Name>"
set -euo pipefail
if [[ $# -ne 2 ]]; then
  echo "usage: $0 <github-user-or-org> \"<Your Name>\"" >&2
  exit 2
fi
user="$1"
name="$2"
if [[ ! "$user" =~ ^[A-Za-z0-9-]+$ ]]; then
  echo "invalid GitHub user: $user" >&2
  exit 2
fi
cd "$(dirname "${BASH_SOURCE[0]}")/.."
# while-read instead of mapfile: macOS ships bash 3.2.
files=()
while IFS= read -r file; do files+=("$file"); done < <(grep -rlE 'YOUR_GITHUB_USER|YOUR_NAME' --exclude-dir=node_modules --exclude-dir=.git --exclude=configure.sh . || true)
for file in "${files[@]+"${files[@]}"}"; do
  NAME="$name" USER_ID="$user" perl -pi -e 's/YOUR_GITHUB_USER/$ENV{USER_ID}/g; s/YOUR_NAME/$ENV{NAME}/g' "$file"
done
echo "Replaced placeholders in ${#files[@]} files:"
printf '  %s\n' "${files[@]}"
