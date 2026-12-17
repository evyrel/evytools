#!/bin/bash
set -euo pipefail
: "${EVY_HOME:?source scripts/env.sh first}"
node scripts/check.mjs
version=$(node -p "require('./package.json').version")
dest="$EVY_HOME/releases"
mkdir -p "$dest"/{app,dmg,checksums} "$dest/$version"
image="$dest/$version/evytools-x86_64.dmg"
test ! -e "$image"
npm run tauri build -- --ci --bundles app
bundle="$CARGO_TARGET_DIR/release/bundle/macos/evytools.app"
test "$(lipo -archs "$bundle/Contents/MacOS/evytools")" = x86_64
test "$(plutil -extract CFBundleShortVersionString raw "$bundle/Contents/Info.plist")" = "$version"
test -s "$bundle/Contents/Resources/icon.icns"
stage=$(mktemp -d "$TMPDIR/image.XXXXXX")
ditto "$bundle" "$stage/evytools.app"
ln -s /Applications "$stage/Applications"
hdiutil create -quiet -volname evytools -format UDZO -srcfolder "$stage" "$image"
hdiutil verify "$image"
mount=$(mktemp -d "$TMPDIR/verify.XXXXXX")
hdiutil attach -readonly -nobrowse -noautoopen -mountpoint "$mount" "$image"
trap 'hdiutil detach "$mount"' EXIT
diff -qr "$stage/evytools.app" "$mount/evytools.app"
ditto "$mount/evytools.app" "$dest/app/evytools.app"
cp "$image" "$dest/dmg/evytools.dmg"
cd "$dest/$version"
shasum -a 256 evytools-x86_64.dmg >sha256sums.txt
shasum -a 256 -c sha256sums.txt
cp sha256sums.txt "$dest/checksums/"
