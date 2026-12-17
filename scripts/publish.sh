#!/bin/bash
set -euo pipefail
: "${EVY_HOME:?source scripts/env.sh first}"
repo=evyrel/evytools
test "$(gh api user --jq .login)" = evyrel
test "$(git branch --show-current)" = main
test -z "$(git status --porcelain)"
test "$(git rev-parse HEAD)" = "$(gh api repos/$repo/commits/main --jq .sha)"
bash scripts/audit.sh
node scripts/check.mjs
version=$(node -p "require('./package.json').version")
[[ "$version" == 0.* ]]
notes="docs/releases/$version.md"
test -s "$notes"
dir="$EVY_HOME/releases/$version"
(cd "$dir" && shasum -a 256 -c sha256sums.txt)
gh release create "v$version" --repo "$repo" --prerelease --target "$(git rev-parse HEAD)" --title "evytools v$version" --notes-file "$notes" "$dir/evytools-x86_64.dmg" "$dir/sha256sums.txt"
download=$(mktemp -d "$TMPDIR/release.XXXXXX")
gh release download "v$version" --repo "$repo" --dir "$download"
cmp "$download/sha256sums.txt" "$dir/sha256sums.txt"
(cd "$download" && shasum -a 256 -c sha256sums.txt)
