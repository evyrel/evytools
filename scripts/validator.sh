#!/bin/bash
set -euo pipefail
: "${EVY_HOME:?source scripts/env.sh first}"
cd "$EVY_HOME/dependencies/opencore"
if test ! -f oc.zip; then
  curl --fail --location --proto '=https' --max-time 180 -o oc.zip https://github.com/acidanthera/OpenCorePkg/releases/download/1.0.8/OpenCore-1.0.8-RELEASE.zip
fi
echo "2011e8b7216ecb2645d97ea710df965947edd406846e92050b9bc4190be6d27b  oc.zip" | shasum -a 256 -c -
unzip -nq oc.zip Utilities/ocvalidate/ocvalidate X64/EFI/OC/OpenCore.efi Docs/Sample.plist
echo "c76f907d5caad299889a2314ae68f03cd8538ad53f65a3c2c7c95ae0d0bb0b38  Utilities/ocvalidate/ocvalidate" | shasum -a 256 -c -
