#!/bin/bash
set -euo pipefail
: "${EVY_HOME:?source scripts/env.sh first}"
umask 077
cargo build --manifest-path src-tauri/Cargo.toml --locked -p evy-core --example recovery_check
probe="$CARGO_TARGET_DIR/debug/examples/recovery_check"
base=$(mktemp -d "$EVY_HOME/temporary/recovery.XXXXXX")
mount="$base/media"
image="$base/test.sparseimage"
mkdir -p "$mount" "$base/EFI/OC/Kexts" "$base/EFI/BOOT"
printf '%s\n' '<plist version="1.0"><dict/></plist>' > "$base/EFI/OC/config.plist"
printf 'fixture\0only' > "$base/EFI/BOOT/BOOTx64.efi"
hdiutil create -quiet -size 128m -type SPARSE -fs APFS -volname evytools-test "$image"
for phase in backup restore; do
  hdiutil attach -quiet -owners on -nobrowse -noautoopen -mountpoint "$mount" "$image"
  trap 'hdiutil detach -quiet "$mount"' EXIT
  "$probe" "$base" "$phase"
  hdiutil detach -quiet "$mount"
  trap - EXIT
done
hdiutil attach -quiet -readonly -nobrowse -noautoopen -mountpoint "$mount" "$image"
trap 'hdiutil detach -quiet "$mount"' EXIT
diff -qr "$base/EFI" "$mount"/recovery-fixture/evytools/staging/*/EFI
echo "Verified backup, remount, restore, ZIP round trip and read-only comparison."
