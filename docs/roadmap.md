# roadmap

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
| EFI and disks | inspect disks, import a mounted partition, folder or ZIP | independent boot tests, EFI builder |
| config.plist and OpenCore | typed tree editor, preview, staging, four matching validators | more version pins |
| backups | verify hashes, compare snapshots, export and restore to staging | independent recovery media tests |
| boot logs and help | keyword matches, repeat counts, comparison, offline articles | comparison beyond 10000 lines and a larger error catalog |
| kext | inspect metadata, dependencies and load order | managed installation and rollback |
| GPU, audio, network and sleep | device reports, power settings and local checks | hardware-specific diagnostic rules |
| USB and ACPI | device inventory, AML length and checksum checks | port mapping, map export and iasl |
| NVRAM | selected boot fields, read-only | broader safe field coverage |
| macOS | architecture and minimum version checks | target-version compatibility matrix |
| monitoring | live readings and optional 7-day history | longer hardware trials, additional sensors |

## still open

- additional validators, USB mapping, iasl integration
- extended log analysis, explainable repair workflows and independent recovery tests
- background monitoring, additional sensor support and compatibility checks
- notifications and storage migration

privileged changes require an independently tested authorization and recovery path. this build keeps the original EFI read-only.

## русский

в первой сборке обновлены диагностика, показатели памяти, оформление и навигация. во второй сборке появились проверка смонтированного раздела перед импортом, редактор дерева plist, подбор версии ocvalidate и сравнение копий. в третьей сборке появились семидневная история и показания GPU. для итоговой оценки теперь требуется полное сканирование. впереди карта USB, интеграция iasl, анализ больших журналов и фоновый мониторинг. также запланированы уведомления и перенос хранилища.

## границы модулей

| раздел | доступно | в планах |
| --- | --- | --- |
| EFI и диски | просмотр дисков, импорт смонтированного раздела, папки или ZIP | конструктор EFI, независимая проверка загрузки |
| config.plist и OpenCore | редактор дерева, предпросмотр, рабочая копия, четыре версии валидатора | дополнительные версии |
| резервные копии | проверка хешей, сравнение, экспорт, восстановление в staging | испытания на отдельном носителе |
| журналы и справка | поиск по ключевым словам, повторы, сравнение, локальные статьи | сравнение за пределами 10000 строк и расширенный каталог ошибок |
| kext | метаданные, зависимости, порядок загрузки | установка и откат |
| GPU, аудио, сеть и сон | сведения об устройствах, параметры питания, локальные проверки | правила диагностики для конкретного оборудования |
| USB и ACPI | список устройств, длина и контрольные суммы AML | карта портов, экспорт карты, iasl |
| NVRAM | чтение отдельных загрузочных полей | расширение списка безопасных полей |
| macOS | архитектура и минимальная версия | совместимость с целевой версией |
| мониторинг | текущие данные и история за 7 дней по выбору пользователя | длительные испытания и дополнительные датчики |

запись на исходную EFI остаётся отключённой до проверки авторизации и независимого восстановления.
