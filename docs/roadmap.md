# roadmap

## 0.2.0-alpha.2

- identify mounted EFI partitions and recheck the target before import
- inspect typed plist changes and stage candidates against the preview hash
- match four official versions of ocvalidate and compare verified backups

## 0.2.0-alpha.1

- diagnostic coverage and equal weights, separate memory counters
- system text and typography in english and russian, transparent product icon
- optional introduction, larger text, compact rows and darker glass
- 19 sections with separate network, sleep and update views

## still open

- additional validators, USB mapping, iasl integration
- extended log analysis, explainable repair workflows and independent recovery tests
- long-term monitoring, additional sensor support and compatibility checks
- menu bar, notifications and storage migration

privileged changes require an independently tested authorization and recovery path. this build keeps the original EFI read-only.

## русский

в первой сборке обновлены диагностика, показатели памяти, оформление и навигация. во второй сборке появились проверка смонтированного раздела перед импортом, редактор дерева plist, подбор версии ocvalidate и сравнение копий. впереди карта USB, интеграция iasl, анализ больших журналов и долговременная история. также запланированы меню macOS, уведомления и перенос хранилища.

запись на исходную EFI остаётся отключённой до проверки авторизации и независимого восстановления.
