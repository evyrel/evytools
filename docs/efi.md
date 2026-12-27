# EFI review and recovery | проверка и восстановление EFI

## English

1. Start with a copy of the EFI directory. Choose the directory containing OC or BOOT, or import its ZIP. The active boot partition cannot be inferred from a matching name.
2. For a disk, compare its physical parent, size and device identifier. The read-only request requires confirmation. The native service refreshes the disk map, requires a unique partition UUID, and rechecks type, parent and mounted state before calling diskutil. If access is denied or the device changes, refresh the map. A disconnected device can be replaced between checks. Never rely on a disk number alone.
3. The app only offers to unmount a partition it requested during this session. The native service also requires a read-only volume and a canonical mount directory directly below /Volumes. No forced eject is issued. Close applications using the volume if macOS reports it busy.
4. Import creates a snapshot. Reopen the source after any external change. In the SHA-256 tab, inspect individual digests. Use Compare to inspect added, removed and modified paths. Check the selected OpenCore version before running its matching ocvalidate.
5. Back up the snapshot and verify the copy. Review typed edits and the preview before saving a separate candidate to staging. Restore also creates a separate directory. Compare its contents with the verified backup. A hash match confirms the bytes. It cannot establish bootability.
6. Keep an independent recovery medium. Never replace your only working EFI with a candidate. Archives and raw logs may contain serials and identifiers. Inspect them locally before sharing.

The mount workflow has automated checks for confirmation, duplicate identifiers, missing parents, stale state and unowned mounts. This preview has no physical boot or recovery certification.

## Русский

1. Начните с копии каталога EFI. Откройте папку с OC или BOOT либо импортируйте ZIP. Совпадение имени не определяет активный загрузочный раздел.
2. Для диска сверьте физический накопитель, размер и идентификатор. Подтвердите подключение только для чтения. Перед вызовом diskutil приложение обновляет карту дисков, проверяет уникальность UUID, тип раздела, родительский диск и состояние подключения. При отказе macOS или замене устройства обновите карту. Не полагайтесь только на номер диска.
3. Приложение предлагает отключить только те разделы, которые оно подключало в этом сеансе. Дополнительно проверяются режим чтения и путь непосредственно внутри /Volumes. Принудительного отключения нет. Если том занят, закройте использующие его приложения.
4. При импорте создаётся снимок. После внешних изменений откройте источник заново. На вкладке SHA-256 доступны контрольные суммы файлов. Сравнение показывает добавленные, удалённые и изменённые пути. Перед запуском ocvalidate проверьте соответствие версии OpenCore.
5. Создайте резервную копию и проверьте её. Изучите предварительный список правок. Изменённый вариант и восстановленная копия сохраняются отдельно в staging. Сравните их с проверенной копией. Совпадение хешей подтверждает содержимое файлов, но не гарантирует загрузку.
6. Храните отдельный носитель восстановления. Сохраняйте единственную рабочую EFI без изменений. Архивы и журналы могут содержать серийные номера и идентификаторы. Перед отправкой проверьте их локально.

Автоматические тесты проверяют подтверждение, дубли UUID, отсутствие диска, изменение состояния и запрет на отключение чужих томов. Загрузка и восстановление на физическом носителе в этой версии не проверены.
