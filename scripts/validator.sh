#!/bin/bash
set -euo pipefail
: "${EVY_HOME:?source scripts/env.sh first}"
wanted=${1:-1.0.8}
found=0
while read -r version archive loader validator; do
  [[ "$wanted" == all || "$wanted" == "$version" ]] || continue
  found=1
  (
    dir="$EVY_HOME/dependencies/opencore"
    if [[ "$version" != 1.0.8 ]]; then dir="$dir/$version"; fi
    mkdir -p "$dir"
    cd "$dir"
    test "$(pwd -P)" = "$dir"
    if [[ ! -f oc.zip ]]; then
      tmp=$(mktemp "$dir/download.XXXXXX")
      trap 'rm -f "$tmp"' EXIT
      curl -q --fail --location --proto '=https' --max-time 180 -o "$tmp" \
        "https://github.com/acidanthera/OpenCorePkg/releases/download/$version/OpenCore-$version-RELEASE.zip"
      echo "$archive  $tmp" | shasum -a 256 -c -
      mv -n "$tmp" oc.zip
    fi
    echo "$archive  oc.zip" | shasum -a 256 -c -
    unzip -nq oc.zip Utilities/ocvalidate/ocvalidate X64/EFI/OC/OpenCore.efi Docs/Sample.plist </dev/null
    echo "$loader  X64/EFI/OC/OpenCore.efi" | shasum -a 256 -c -
    echo "$validator  Utilities/ocvalidate/ocvalidate" | shasum -a 256 -c -
    echo "OpenCore $version"
  )
done < "$(dirname "$0")/../resources/validators.txt"
if [[ "$found" == 0 ]]; then echo "unknown OpenCore version" >&2; exit 1; fi
