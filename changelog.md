# changelog

## 2.0.0-alpha.4 · 2026-12-31 · preview

- restore application state in one database query, follow live Reduce Motion changes and add a [native launch measurement](docs/releases/2.0.0-alpha.4.md)

При запуске состояние приложения читается одним запросом. Системная настройка движения применяется сразу. Добавлен инструмент измерения запуска.

## 2.0.0-alpha.3 · 2026-12-31 · preview

- add read-only CPU temperature, reduce scan process launches and [exercise recovery on a remounted APFS image](docs/releases/2.0.0-alpha.3.md)

Добавлены температура CPU и проверка восстановления на повторно подключённом образе APFS. Сокращено число процессов при сканировании.

## 2.0.0-alpha.2 · 2026-12-31 · preview

- select a local volume, show available GPU temperatures and stage [verified kext archives](docs/releases/2.0.0-alpha.2.md)

Добавлены выбор тома, температура GPU при наличии датчика и подготовка обновлений kext на отдельной копии EFI.

## 2.0.0-alpha.1 · 2026-12-22 · preview

- rebuild the overview, add live volume telemetry and separate coverage from health
- inspect OpenCore sections, compare kext versions and confirm read-only EFI mounts

Обновлены обзор, сбор показателей, диагностика, проверка OpenCore и сравнение версий kext. Подключение EFI только для чтения требует подтверждения.

## 0.2.0-alpha.5 · 2026-12-20 · preview

- search and compare complete boot logs up to 32 MiB each, including long lines and events after entry 10000
- show 100 results per page, retain the last 50 sleep and wake events and clear logs on request
- add a bilingual reference with ten search terms and reduce false keyword matches

поиск и сравнение охватывают весь журнал. добавлены переход к странице, очистка журналов и справочник сообщений. раздел сна показывает последние 50 событий из всего файла.

## 0.2.0-alpha.4 · 2026-12-20 · preview

- map USB ports, compare two snapshots, save physical labels and export a private plist
- inspect AML and DAT headers and highlight differences between two tables
- preview missing EFI files from a pinned OpenCore archive, validate and build a separate candidate

добавлены карта портов USB с подписями и экспортом, сравнение заголовков ACPI и сборка отдельной копии EFI из проверенного архива OpenCore.

## 0.2.0-alpha.3 · 2026-12-20 · preview

- show GPU load when available and add optional 7-day CPU, GPU and RAM history in SQLite
- withhold the score after quick or cancelled scans and incomplete SMART readings
- distinguish invalid kext metadata from a damaged config.plist
- normalize CRLF boot logs for comparison and preserve UTF-8 at the preview boundary
- verify the storage device before creating directories

добавлены показания GPU и запись CPU, GPU и RAM за 7 дней по выбору пользователя. быстрый и отменённый сканы больше не дают итоговый балл. исправлены проверка SMART, классификация ошибок kext, сравнение журналов и проверка тома хранилища.

## 0.2.0-alpha.2 · 2026-12-17 · preview

- recheck mounted EFI partitions before import or opening Finder
- edit typed XML and binary plist trees with search, undo, redo and SHA-256 preview
- select a matching ocvalidate for OpenCore 1.0.5 - 1.0.8 x64 releases
- name, inspect, compare and export verified backups
- distinguish staging from recovery in local history

добавлены проверка раздела EFI перед импортом, редактор дерева plist, выбор валидатора и сравнение копий. подготовка правок и восстановление теперь различаются в истории.

## 0.2.0-alpha.1 · 2026-12-17 · preview

- show diagnostic progress until all applicable checks have results
- distinguish estimated RAM use from free pages and show pressure, swap and wired memory
- add network, sleep and updates to the sidebar and restore the last page
- revise english and russian labels, numeric units, system typography and glass surfaces
- replace the product icon and refresh the interface gallery with masked captures

вместо преждевременной оценки показан ход проверок. добавлены сведения о памяти, разделы сети, сна и обновлений. обновлены типографика, переводы и значок приложения.

## 0.1.1 · 2026-12-17 · preview

### added

- live resource readings, boot details and recent events on the overview
- expandable EFI file tree, kext release column and diagnostic filters
- selectable log entries with keyword explanations
- mount paths in advanced mode

### improved

- system typography, monochrome icons, sidebar grouping and glass surfaces
- narrow layouts and reduced motion

### fixed

- compact navigation retains its expand button
- checking releases from kext keeps the table in view

### known issues

- the score excludes unknown checks
- unsigned build for Intel, tested on macOS 15.8.3

## 0.1.0 · 2026-12-17 · preview

### added

- project-local toolchain, cache and build paths
- macOS hardware and disk collectors, boot trace parser and local sqlite store
- read-only efi import, plist checks, verified backups and recovery to staging
- bilingual tauri window, command palette and local help
- hardware monitor, diagnostic score with coverage and txt summaries
- working copy editor with undo, redo and optional ocvalidate 1.0.8
- intel packaging, checksums and github actions checks

### improved

- bilingual installation, usage and build instructions
- local Git hooks and CI checks for typography, links and version metadata

### fixed

- unavailable disk space no longer appears as zero
- Metal support uses a readable label

### known issues

- only the opencore 1.0.8 x64 release is recognized for official validation
- full hardware scans may take tens of seconds on busy disks
- no developer id signature or notarization
