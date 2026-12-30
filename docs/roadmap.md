# roadmap

## 2.0.0-alpha.3

- read-only TC0D sensor, bounded disk inventory and a recovery drill on a remounted test image
- still open - additional sensor types, independent physical boot trials and foreground profiling

## 2.0.0-alpha.2

- monitored local volumes, IOAccelerator GPU temperatures and offline staging from six pinned archives
- remaining work includes CPU sensors, signature verification and physical recovery tests

## 2.0.0-alpha.1

- monochrome system overview, vertical coverage indicator and four live dials
- read-only EFI mount requests, OpenCore structure review, kext version comparisons and separate diagnostic observations
- still open: verified temperature sources, physical media selection, signed update staging and broader hardware validation

## 0.2.0-alpha.5

- search and compare full logs, inspect the last 50 sleep events and search from the offline catalog

## 0.2.0-alpha.4

- observed USB port map, saved labels and plist export
- ACPI header comparison and verified OpenCore file assembly

## 0.2.0-alpha.3

- opt-in 7-day history and GPU utilization where reported
- require a full scan and check SMART coverage across physical disks

## 0.2.0-alpha.2

- identify mounted EFI partitions and recheck the target before import
- inspect typed plist changes and stage candidates against the preview hash
- match four official versions of ocvalidate and compare verified backups

## 0.2.0-alpha.1

- diagnostic coverage and equal weights, separate memory counters
- system text and typography in english and russian, transparent product icon
- optional introduction, larger text, compact rows and darker glass
- 19 sections with separate network, sleep and update views

## module coverage

| area | available | still open |
| --- | --- | --- |
| EFI and disks | inspect disks, request a read-only mount, import a mounted partition, folder or ZIP, add missing OpenCore files | independent boot tests |
| config.plist and OpenCore | typed tree editor, preview, staging, four matching validators | more version pins |
| backups | verify hashes, compare snapshots, export and restore to staging | independent recovery media tests |
| boot logs and help | full log search and comparison, repeat counts, offline articles | more rules and event context |
| kext | inspect metadata, numeric versions, OS minimums, dependencies and load order, stage pinned updates | managed installation and rollback |
| GPU, audio, network and sleep | device reports, power settings and local checks | hardware-specific diagnostic rules |
| USB and ACPI | port mapping, report export, AML header comparison | installable maps and iasl |
| NVRAM | selected boot fields, read-only | broader safe field coverage |
| macOS | architecture and minimum version checks | target-version compatibility matrix |
| monitoring | live readings and optional 7-day history | longer hardware trials, additional sensors |

## still open

- additional validators, installable USB maps, iasl integration
- extended log analysis, explainable repair workflows and independent recovery tests
- background monitoring, additional sensor support and compatibility checks
- notifications and storage migration

privileged changes require an independently tested authorization and recovery path. this build keeps the original EFI read-only.

## русский

в первой сборке обновлены диагностика, показатели памяти, оформление и навигация. во второй сборке появились проверка смонтированного раздела перед импортом, редактор дерева plist, подбор версии ocvalidate и сравнение копий. в третьей сборке появились семидневная история и показания GPU. для итоговой оценки теперь требуется полное сканирование. в четвёртой сборке добавлены карта USB, сравнение ACPI и конструктор EFI. в пятой сборке доступен поиск по всему журналу. впереди интеграция iasl и фоновый мониторинг. также запланированы уведомления и перенос хранилища.

## границы модулей

| раздел | доступно | в планах |
| --- | --- | --- |
| EFI и диски | просмотр дисков, подключение только для чтения, импорт смонтированного раздела, папки или ZIP, добавление файлов OpenCore | независимая проверка загрузки |
| config.plist и OpenCore | редактор дерева, предпросмотр, рабочая копия, четыре версии валидатора | дополнительные версии |
| резервные копии | проверка хешей, сравнение, экспорт, восстановление в staging | испытания на отдельном носителе |
| журналы и справка | поиск и сравнение полных журналов, повторы, локальные статьи | новые правила и контекст событий |
| kext | метаданные, зависимости, порядок загрузки, подготовка обновлений | установка и откат |
| GPU, аудио, сеть и сон | сведения об устройствах, параметры питания, локальные проверки | правила диагностики для конкретного оборудования |
| USB и ACPI | карта портов, экспорт отчёта, сравнение заголовков AML | установочная карта, iasl |
| NVRAM | чтение отдельных загрузочных полей | расширение списка безопасных полей |
| macOS | архитектура и минимальная версия | совместимость с целевой версией |
| мониторинг | текущие данные и история за 7 дней по выбору пользователя | длительные испытания и дополнительные датчики |

запись на исходную EFI остаётся отключённой до проверки авторизации и независимого восстановления.
