<p align="center">
  <img src="docs/assets/branding/icon.svg" width="128" height="128" alt="">
</p>
<h1 align="center">evytools</h1>
<p align="center">
  hardware monitoring, boot diagnostics and EFI inspection for Intel macOS.<br>
  мониторинг оборудования, диагностика загрузки и проверка EFI на Intel macOS.
</p>
<p align="center">
  <a href="#english">english</a> · <a href="#русский">русский</a> ·
  <a href="https://github.com/evyrel/evytools/releases">download / скачать</a> ·
  <a href="changelog.md">changelog</a>
</p>

## english

**0.1.1 preview for Intel.** use evytools to inspect a Hackintosh, compare two boots or review an OpenCore configuration before changing it. the app reads an imported EFI and saves edits in a separate folder. it never mounts a partition or writes to firmware.

### installation and requirements

1. download `evytools-x86_64.dmg` and `sha256sums.txt` from [releases](https://github.com/evyrel/evytools/releases). in their folder, run `shasum -a 256 -c sha256sums.txt` and check for `OK`.
2. open the image, copy `evytools.app` to Applications and launch it. this preview has no Developer ID signature or notarization. if macOS blocks it, follow the [source build](#development) instructions with system protections enabled.
3. connect the DATA volume or choose a parent folder for local storage. the default is `/Volumes/DATA/evytools`. switching folders opens a separate store and leaves existing history in place.

the build targets macOS 12 on x86_64. tested on Intel with macOS 15.8.3. earlier versions and AMD processors still need testing.

### interface

the overview places the score beside the number of completed checks. select the ring to see the evidence. the side panel shows the boot environment, live CPU load, free memory pages and recent local events. CPU load appears after two samples. a dash means a reading is unavailable.

press **⌘K** to find a tool or an offline guide. use the sidebar to switch between the hardware overview, disk layout, EFI inspector and boot logs. settings control language, motion, sidebar size and scan history. advanced mode reveals raw fields, disk identifiers and reported mount paths. turn off transparency and motion in settings if needed.

### features and usage

- **system.** run a scan to check CPU, memory, graphics, audio, USB, PCI, network and disks. the score counts successful checks among completed ones. read the coverage beside it. unknown checks are excluded.
- **EFI.** open a folder containing OC or BOOT, or import a ZIP. expand a folder in the SHA-256 tab, select a file to inspect its hash and review XML or binary plists. review missing paths, kext dependencies, load order and AML checksums. reopen the snapshot after external edits.
- **configuration.** edit a string, integer or boolean. review the changes and undo individual edits. staging creates a backup and writes a separate candidate. optional `ocvalidate` requires the matching OpenCore 1.0.8 x64 release. run `bash scripts/validator.sh` in the development environment to install it in the default store.
- **recovery.** create a backup, verify the manifest and choose *restore copy*. inspect the new EFI in `staging`. successful validation cannot guarantee a bootable system.
- **boot.** open two logs, filter repeated errors and compare the first differing lines. select a line to review a keyword match. check surrounding events before attributing a failure to a particular driver.

### architecture and privacy

React and TypeScript call a Rust core through Tauri. the core reads sysctl, system_profiler, diskutil and selected NVRAM fields. SQLite holds settings, history and backup metadata. [implementation notes and limits](docs/architecture.md)

only a manual release check contacts GitHub. TXT summaries stay local. backups and raw logs can contain identifiers. inspect them before sharing.

### development

use Xcode Command Line Tools, Node 24, stable Rust, rustfmt and clippy. clone into a directory named `workspace` inside `evytools`. from the checkout in a separate shell, run the following commands. if you use rustup, install stable after sourcing the environment with `rustup default stable` and `rustup component add rustfmt clippy` in the isolated toolchain directory.

```sh
source scripts/env.sh
git config --local core.hooksPath .githooks
node scripts/typography.mjs
node scripts/check.mjs
npm ci --ignore-scripts
npm run lint
npm test
npm run build
npx playwright install chromium --only-shell
npm run ui
cargo fmt --manifest-path src-tauri/Cargo.toml --all --check
cargo clippy --manifest-path src-tauri/Cargo.toml --locked --workspace --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml --locked --workspace
npm run tauri build -- --ci --bundles app
open "$CARGO_TARGET_DIR/release/bundle/macos/evytools.app"
```

### roadmap and license

next steps include more validator versions, USB mapping, iasl integration and independent recovery tests. see the [changelog](changelog.md).

by [evyrel](https://github.com/evyrel) · [MIT](LICENSE) · [third-party notices](resources/notices.txt)

## русский

**Предварительная версия 0.1.1 для Intel.** В evytools можно проверить оборудование Hackintosh, сравнить две загрузки и изучить конфигурацию OpenCore. Приложение читает импортированную EFI и сохраняет правки в отдельной папке. Оно не монтирует разделы и не меняет прошивку.

### установка и требования

1. Скачайте `evytools-x86_64.dmg` и `sha256sums.txt` со [страницы релизов](https://github.com/evyrel/evytools/releases). В папке загрузки выполните `shasum -a 256 -c sha256sums.txt` и проверьте, что команда вернула `OK`.
2. Откройте образ, скопируйте `evytools.app` в «Программы» и запустите приложение. У сборки нет подписи Developer ID и нотарификации. Если macOS блокирует запуск, [соберите приложение из исходников](#разработка), оставив системную защиту включённой.
3. Подключите том DATA или выберите родительскую папку для локальных данных. По умолчанию используется `/Volumes/DATA/evytools`. При смене папки приложение открывает отдельное хранилище. История остаётся на прежнем месте.

Целевая версия macOS для сборки x86_64 - 12. Проверено на Intel с macOS 15.8.3. Более ранние версии и процессоры AMD требуют отдельной проверки.

### интерфейс

В обзоре рядом с оценкой указано количество выполненных проверок. Нажмите на кольцо, чтобы изучить результаты. Справа находятся сведения о загрузчике, загрузка процессора, объём свободных страниц памяти и последние события. Для расчёта загрузки процессора нужны два замера. Дефис означает отсутствие данных.

Нажмите **⌘K** для поиска инструментов и справки. В боковом меню доступны обзор оборудования, структура дисков, проверка EFI и журналы загрузки. В настройках можно сменить язык, настроить анимацию, ширину меню и историю сканирования. Расширенный режим показывает имена полей, идентификаторы дисков и доступные точки монтирования. Анимацию и прозрачность можно отключить.

### возможности и работа с данными

- **Система.** Запустите сканирование для проверки процессора, памяти, графики, звука, USB, PCI, сети и дисков. Оценка показывает долю успешных проверок среди выполненных. Рядом указано их количество. Неизвестные результаты исключены из расчёта.
- **EFI.** Откройте папку с OC или BOOT либо импортируйте ZIP. Раскройте папку на вкладке SHA-256, выберите файл для просмотра хеша и проверьте XML или бинарный plist. Обратите внимание на отсутствующие файлы, зависимости и порядок загрузки kext, контрольные суммы AML. После внешних правок откройте снимок заново.
- **Конфигурация.** Измените строку, целое или логическое значение. Проверьте список правок и отмените лишние. Перед записью рабочей копии приложение создаст резервную. Утилита `ocvalidate` доступна для соответствующей сборки OpenCore 1.0.8 x64 release. Для установки в стандартное хранилище выполните `bash scripts/validator.sh` в окружении разработки.
- **Восстановление.** Создайте резервную копию, проверьте манифест и выберите «Восстановить копию». Изучите новую EFI в папке `staging`. Успешная проверка не гарантирует загрузку.
- **Загрузка.** Откройте два журнала, отфильтруйте повторяющиеся ошибки и сравните первые различающиеся строки. Выберите строку, чтобы прочитать пояснение. Проверьте соседние события перед выводом о причине сбоя.

### архитектура и приватность

Интерфейс на React и TypeScript обращается к ядру на Rust через Tauri. Ядро читает sysctl, system_profiler, diskutil и отдельные поля NVRAM. В SQLite хранятся настройки, история и сведения о копиях. [Устройство и ограничения](docs/architecture.md)

Приложение обращается к GitHub при ручной проверке релизов. Сводки TXT остаются на компьютере. В копиях и журналах встречаются идентификаторы. Проверьте их перед публикацией.

### разработка

Установите Xcode Command Line Tools, Node 24, стабильный Rust, rustfmt и clippy. Клонируйте проект в каталог `workspace` внутри `evytools`. Из корня репозитория в отдельном терминале выполните [команды сборки и запуска](#development). При использовании rustup после подключения окружения выполните `rustup default stable` и `rustup component add rustfmt clippy` для изолированной установки.

### планы и лицензия

В планах поддержка других версий валидатора, карты USB, интеграция iasl и проверка независимого восстановления. [История изменений](changelog.md).

Автор [evyrel](https://github.com/evyrel) · [MIT](LICENSE) · [лицензии зависимостей](resources/notices.txt)
