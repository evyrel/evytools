# implementation notes

## storage

the application remembers the selected parent and a digest of the macOS volume uuid in its defaults domain. after checking the mount, the storage manager opens a user-owned evytools directory. it rechecks device and directory identity during the session. a change of volume requires a new selection. selecting a folder switches stores without migrating history.

rusqlite keeps the bundled sqlite engine and synchronous transactions in the independent core. the desktop shell runs commands on the async runtime. sqlx would add a pool and asynchronous database plumbing for short local operations that currently share one session. the database uses a rollback journal, full synchronization, a schema version and an integrity check at open. sqlite handles hot journal recovery. database copies use the sqlite backup api and a separate integrity check.

## data flow

- macOS collectors use fixed commands and argument lists. the display scanner reads system_profiler separately from audio, usb, pci, bluetooth and network groups. missing fields remain unknown.
- diskutil plist output describes disks, containers, partitions and efi candidates. no active partition is inferred. the cpu monitor samples mach ticks while the overview or hardware page is visible. the RAM estimate sums anonymous, wired and compressor-resident pages from vm_stat. it does not reproduce activity monitor. free pages are separate. the graph keeps up to 60 CPU readings in the current view. IOAccelerator supplies the highest available Device Utilization % across GPU devices. missing or invalid readings are excluded. this is a device counter, not an average across GPUs.

- monitor history is off by default. while the overview or hardware page is visible, the recorder stores at most one snapshot per minute after a second sample. CPU uses the delta of Mach ticks. a gap over 65 seconds resets the baseline. SQLite stores timestamps, CPU and GPU percentages and estimated RAM bytes. seven rolling 24-hour averages exclude missing values per metric and omit empty periods. old rows are pruned on storage open and on new writes. disabling recording leaves existing history subject to the same retention. database backups can retain older rows.

- pmset supplies a fixed list of numeric power fields. process names and assertion descriptions are discarded.
- the efi importer accepts an extracted folder or a zip. a snapshot is limited to 256 mib, 64 mib per file and 8192 files. paths with traversal or links are rejected. config.plist must be smaller than 4 mib. the inspector checks eight section types, selected arrays, enabled paths, bundle dependencies, duplicates and aml lengths and checksums. review each finding against the target version.
- the editor works on dictionaries and arrays in XML and binary plists. it preserves unknown keys and scalar types, including dates, hexadecimal data and real numbers. protected fields are hidden. nonempty containers cannot be removed. the limit is 128 edits, 28 levels and 12000 displayed nodes. long values are read-only. preview serializes the candidate and reads it back. staging repeats the edit on a verified copy and checks the SHA-256 against the preview.
- backups contain original files, including private fields. the manifest records hashes, directories, source path digest, version, time, purpose and optional labels. verification checks the manifest digest in SQLite and rereads the snapshot. recovery writes a separate candidate. export rereads the ZIP and compares every file hash and directory before saving it in `reports`. the archive is unencrypted and contains the EFI tree only. keep it private.
- before opening a mounted EFI, the app queries diskutil again and checks partition identifier, parent disk, partition type, UUID and mount path. a separate confirmation requests diskutil mount readOnly by UUID after rechecking a unique EFI on a physical parent. macOS may deny access. only read-only volumes mounted during this session can be unmounted here. no forced eject or privilege escalation.
- boot analysis keeps the latest import (up to 32 MiB) in memory. comparison uses the previous import and ignores blank lines, CRLF differences and leading numeric timing fields. Rust compares full line bytes, returns the first differing pair with original line numbers and releases the earlier raw file. a search scans all nonempty lines and returns up to 100 excerpts per page. excerpts use up to 1024 bytes of decoded text around a match or difference. sleep shows the last 50 matching events. clearing logs releases the session data. active reads can retain a buffer until completion. raw lines are never written to SQLite. keyword matches do not establish a cause.
- local reports contain selected counts and rule codes. a manual version check contacts the public github releases endpoint for a fixed list of projects. machine data is never included.

## USB, ACPI and EFI assembly

- the USB mapper reads AppleUSBHostPort entries from ioreg. a unique nonzero locationID identifies each observed port. missing child information stays unknown. the app stores labels by location in SQLite. changes to the controller or hub topology can invalidate labels. exported plists include locations, port numbers, hub flags, available connector and connection values and labels. keep them private. they omit device names and serial fields.
- ACPI inspection reads the standard 36-byte table header, compares declared and actual byte counts, checks the signature and sums all bytes modulo 256. SHA-256 distinguishes tables with matching headers. these checks do not interpret AML or replace iasl.
- the builder reads the local oc.zip after matching its SHA-256 against resources/validators.txt. it can supply BOOT/BOOTx64.efi, OC/OpenCore.efi and enabled drivers and tools from X64/EFI. an existing loader must match the selected version. vault files block assembly. no existing file is replaced. preview and confirmation both run the matching ocvalidate. confirmation checks the candidate digest, saves and verifies a backup and writes a separate staging tree. review outstanding findings, including missing third-party files. successful configuration validation does not establish bootability.

## diagnostic coverage

only a full scan can produce a score. starting a scan clears the previous hardware results, including on cancellation. SMART ignores partitions and virtual disks. a physical disk reporting Failing fails the check. otherwise all whole disks must have a known type and every physical disk must report Verified, with at least one physical disk present.

the nine checks cover Intel architecture, the minimum macOS version, reported SMART status, boot fallback, OpenCore, config.plist structure, AML checksums, kext dependencies and referenced paths. a missing required measurement keeps the score pending. when a readable configuration contains no applicable AML or kext files, the corresponding file check is omitted. a missing referenced path remains a finding. optional temperature and GPU telemetry never enter the calculation.

each applicable check has weight one. after all applicable checks finish, the score is 100 times the passed count divided by the applicable count, rounded to the nearest integer. three known results out of nine show progress only. one failure in nine gives 89. review the failed rows and the EFI findings. a complete score only covers these local rules and cannot establish bootability.

## boundaries

[version pins](../resources/validators.txt) list OpenCore version, official archive SHA-256, x64 loader SHA-256 and macOS validator SHA-256. use `bash scripts/validator.sh 1.0.7` for a single release, `all` for 1.0.5 - 1.0.8 or omit the argument for 1.0.8. the installer verifies the [official archive](https://github.com/acidanthera/OpenCorePkg/releases) and extracts test inputs and ocvalidate outside the repository. the app matches the loader and verifies the validator before execution. unknown loaders receive local checks only. the boot picker notes follow Misc | Boot in the corresponding Configuration.pdf.

the signed privileged helper, automated installation, verified boot recovery, firmware writes and automatic update deployment are outside this build. do not rely on a staged copy as a tested recovery device.

## references

- [opencore](https://github.com/acidanthera/OpenCorePkg), [dortania](https://dortania.github.io/OpenCore-Install-Guide/), [lilu](https://github.com/acidanthera/Lilu), [whatevergreen](https://github.com/acidanthera/WhateverGreen), [applealc](https://github.com/acidanthera/AppleALC), [virtualsmc](https://github.com/acidanthera/VirtualSMC)
- [hackintool](https://github.com/benbaker76/Hackintool), [ocauxiliarytools](https://github.com/ic005k/OCAuxiliaryTools), [propertree](https://github.com/corpnewt/ProperTree), [ssdttime](https://github.com/corpnewt/SSDTTime), [mountefi](https://github.com/corpnewt/MountEFI), [usbtoolbox](https://github.com/USBToolBox/tool), [opcore-simplify](https://github.com/lzhoang2801/OpCore-Simplify)
- [phosphor](https://github.com/phosphor-icons/core), [tauri window configuration](https://v2.tauri.app/reference/config/#windowconfig), [github hosted runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)


## desktop interface

the native window uses the sidebar visual effect, a transparent title bar and the macOS window controls. the React layer draws a darker base, a separate sidebar and monochrome surfaces. standard size is 1240 x 800. the minimum is 900 x 620. the overview preserves the two-column arrangement down to the minimum width.

the system font stack lets macOS choose the optical size. page headings scale from 15 to 20 px. tabular dial numbers scale with the available panel width. local Phosphor SVG modules are imported through src/icons.ts. no font files or icon downloads are required at runtime. section changes are immediate. reduced motion disables gauge interpolation and background drift. transparency can be disabled in settings.

the optional visual-qa feature captures the app web view locally for review. the production package excludes the capture code. keep raw captures outside the repository. only reviewed webp images with hardware and personal details hidden may be published.

The AppleSMC client reads TC0D metadata and accepts only a two-byte sp78 value. The read commands follow the [AppleSMC user client protocol](https://github.com/hholtmann/smcFanControl/blob/master/smc-command/smc.h). Connections are scoped to one sample. A 500 ms timeout limits the wait and a process-wide guard prevents accumulating calls if a driver stalls. The UI receives an optional whole-degree value. There is no SMC write path.

The active monitor owns a single sequential polling loop. Hiding the webview clears its timer and CPU baseline. Missing ticks, counter resets and zero elapsed ticks yield no load. The next valid interval starts a new series.

Volume readings come from statfs on /System/Volumes/Data or a selected local mount in a blocking task. The native scan maps disk identifiers to direct children of /Volumes and excludes EFI. Samples recheck the mount path, device name, local flag and device number. The webview supplies only a scan identifier. The fraction unavailable to the current user includes shared APFS allocation. This is a volume view. A physical SSD type or device model cannot be inferred from the mount path. GPU load is the maximum available IOAccelerator counter.

## OpenCore and extensions

Kext preparation operates on the imported snapshot. The native picker retains the local ZIP path for one confirmation. Rust hashes the archive before parsing and matches the bundled release table. Confirmation recomputes a digest of archive, snapshot source, file hashes and proposed directories. A verified backup precedes the staged copy. There is no write to the imported path. See the [procedure and limitations](releases/2.0.0-alpha.2.md).

The OpenCore tab compares the current filtered NVRAM reading with an imported snapshot. The two version sources are kept separate. Counts describe indexed plist values. An incomplete index cannot establish absence. Schema checks still require the matching local validator. Kext version ordering accepts one to four numeric fields with an optional v prefix. Ambiguous tags remain unclassified. LSMinimumSystemVersion only establishes a lower bound and gives no assurance of driver or kernel compatibility.
