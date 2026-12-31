<p align="center">
  <img src="docs/assets/branding/icon.png" width="128" height="128" alt="">
</p>
<h1 align="center">evytools</h1>
<p align="center">
  hardware monitoring, boot diagnostics and EFI inspection for Intel macOS.<br>
  мониторинг оборудования, диагностика загрузки и проверка EFI на Intel macOS.
</p>
<p align="center">
  <a href="#english">english</a> · <a href="#русский">русский</a> ·
  <a href="https://github.com/evyrel/evytools/releases">download | скачать</a> ·
  <a href="changelog.md">changelog</a>
</p>

<p align="center">
  <img src="docs/assets/screenshots/overview.webp" width="960" alt="evytools overview | обзор evytools">
</p>
<p align="center">
  <a href="docs/screenshots.md">interface | интерфейс</a> ·
  <a href="docs/efi.md">EFI safety | работа с EFI</a> ·
  <a href="docs/roadmap.md">roadmap | планы</a>
</p>

## english

**2.0.0-alpha.4 preview for Intel.** use evytools to inspect a Hackintosh, compare two boots or review an OpenCore configuration before changing it. the app reads an imported EFI and saves edits in a separate folder. mounting an EFI requires confirmation and requests read-only access. firmware stays untouched.

### installation and requirements

1. download `evytools-x86_64.dmg` and `sha256sums.txt` from [releases](https://github.com/evyrel/evytools/releases). in their folder, run `shasum -a 256 -c sha256sums.txt` and check for `OK`.
2. open the image, copy `evytools.app` to Applications and launch it. this preview has no Developer ID signature or notarization. if macOS blocks it, follow the [source build](#development) instructions with system protections enabled.
3. connect the DATA volume or choose a parent folder for local storage. the default is `/Volumes/DATA/evytools`. switching folders opens a separate store and leaves existing history in place.

the build targets macOS 12 on x86_64. tested on Intel with macOS 15.8.4. earlier versions and AMD processors still need testing.

### interface

the vertical health scale shows completed checks until all required results are available. select it to inspect the evidence. a quick scan cannot produce a score. SMART requires a verified reading on every physical disk to pass. an unsupported reading leaves the check open unless a disk reports failure. the four dials show CPU and GPU load, estimated RAM usage and selected volume allocation. choose a mounted local volume in **Disks**. the CPU caption includes [AppleSMC TC0D](docs/releases/2.0.0-alpha.3.md) when available. the GPU temperature, when available, is the highest reported value across devices. CPU requires two samples. N/A indicates an unavailable value. see [measurements and limits](docs/diagnostics.md).

choose **OpenCore** on the overview to review the running version, open an EFI and inspect indexed sections. use **More** for disks, backups, USB and updates. the [interface study](docs/design.md) describes the layout.

enable 7-day recording in settings to save up to one reading per minute while the overview or hardware page is visible. open hardware and select **7-day history** for daily averages. GPU load is the highest reported device percentage. missing readings are excluded. recording is off by default.

open help to revisit the first-launch introduction. use the appearance settings for larger text, compact rows or darker glass. press **⌘K** to find a tool or an offline guide. use the sidebar to switch between the hardware overview, disk layout, EFI inspector and boot logs. settings control language, motion, sidebar size and scan history. advanced mode reveals raw fields, disk identifiers and reported mount paths. turn off transparency and motion in settings if needed.

### features and usage

- **USB.** scan ports, connect a device, rescan and filter changes. save labels locally or export a private plist in reports. the map describes observed ports and cannot be installed as a kext.
- **ACPI.** open an AML or DAT file up to 4 MiB. compare the last two headers, lengths, checksums and SHA-256 values. you can also select an AML from the imported EFI.
- **kext.** [prepare an update](docs/releases/2.0.0-alpha.2.md) from a supported RELEASE ZIP. review the file changes before creating a backup and a separate staged copy.
- **EFI builder.** import a folder with OC/config.plist. install a matching archive with `bash scripts/validator.sh 1.0.8` or another supported version. preview the additions, review findings and confirm to create a backup and a candidate in staging. the builder only adds missing OpenCore files. supply your own kexts, ACPI and configuration.

- **system.** run a scan to check CPU, memory, graphics, audio, USB, PCI, network and disks. open an EFI snapshot for boot checks. the score gives each applicable check equal weight. network, sleep and updates have separate pages. sleep displays power settings, active assertions and matching events from an imported log.
- **EFI.** open a folder containing OC or BOOT, or import a ZIP. expand a folder in the SHA-256 tab, select a file to inspect its hash and review XML or binary plists. review missing paths, kext dependencies, load order and AML checksums. reopen the snapshot after external edits. for an already mounted EFI partition, check the parent disk before opening it in Finder or importing it.
- **configuration.** search dictionaries and arrays, edit typed values and review each change. undo or redo edits before staging. the app checks the preview hash, backs up the original and saves a separate candidate.
- **validation.** optional `ocvalidate` support covers official x64 releases of OpenCore 1.0.5 - 1.0.8. run `bash scripts/validator.sh all` in the development environment to install all four versions in the default store. the app uses only a matching validator.
- **recovery.** name a backup and add a comment. verify it to browse files, compare two copies, export a private ZIP or restore into `staging`. the ZIP contains the entire EFI including SMBIOS data. keep it private. verification cannot guarantee a successful boot.
- **boot.** open a log up to 32 MiB. select a term in the offline reference or enter a search and press return. jump to a page of 100 results. open another log to compare full lines, ignoring empty lines and leading timing fields. sleep shows the last 50 matching events. **clear logs** releases the imported data without deleting the source.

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

the [roadmap](docs/roadmap.md) tracks remaining work on validation, monitoring and recovery. see the [changelog](changelog.md).

by [evyrel](https://github.com/evyrel) · [MIT](LICENSE) · [third-party notices](resources/notices.txt)

## русский

**предварительная версия 2.0.0-alpha.4 для Intel.** в evytools можно проверить оборудование Hackintosh, сравнить две загрузки и изучить конфигурацию OpenCore. приложение читает импортированную EFI и сохраняет правки в отдельной папке. для подключения EFI только для чтения нужно подтверждение. прошивка остаётся без изменений.

### установка и требования

1. скачайте `evytools-x86_64.dmg` и `sha256sums.txt` со [страницы релизов](https://github.com/evyrel/evytools/releases). в папке загрузки выполните `shasum -a 256 -c sha256sums.txt` и проверьте, что команда вернула `OK`.
2. откройте образ, скопируйте `evytools.app` в «программы» и запустите приложение. у сборки нет подписи Developer ID и нотарификации. если macOS блокирует запуск, [соберите приложение из исходников](#разработка), оставив системную защиту включённой.
3. подключите том DATA или выберите родительскую папку для локальных данных. по умолчанию используется `/Volumes/DATA/evytools`. при смене папки приложение открывает отдельное хранилище. история остаётся на прежнем месте.

целевая версия macOS для сборки x86_64 - 12. проверено на Intel с macOS 15.8.4. более ранние версии и процессоры AMD требуют отдельной проверки.

### интерфейс

вертикальная шкала показывает число выполненных проверок. итоговая оценка появится, когда будут известны все обязательные результаты. нажмите на шкалу, чтобы изучить их. после быстрой проверки итогового балла нет. для успешной проверки SMART нужен статус Verified у всех физических дисков. если диск не поддерживает SMART, результат остаётся неизвестным, пока ни один диск не сообщает об отказе. четыре шкалы показывают загрузку CPU и GPU, оценку занятой RAM и долю занятого места на выбранном томе. выберите подключённый локальный том в разделе **Диски**. при наличии [AppleSMC TC0D](docs/releases/2.0.0-alpha.3.md) под шкалой CPU отображается температура. если доступны датчики GPU, отображается максимальная температура. для CPU нужны два замера. N/A означает отсутствие данных. подробнее в [описании измерений](docs/diagnostics.md).

выберите **OpenCore** в обзоре, чтобы увидеть текущую версию, открыть EFI и проверить разделы конфигурации. диски, копии, USB и обновления находятся в меню **Ещё**.

в настройках можно включить запись CPU, GPU и RAM за 7 дней. пока открыт обзор или раздел оборудования, сохраняется до одного замера в минуту. в разделе оборудования нажмите **история за 7 дней**, чтобы увидеть средние за каждые сутки. для GPU берётся максимальная загрузка среди доступных устройств. пропуски не учитываются. по умолчанию запись выключена.

в справке можно заново открыть знакомство с приложением. в настройках оформления доступны увеличенный текст, компактные строки и затемнение стекла. нажмите **⌘K** для поиска инструментов и справки. в боковом меню доступны обзор оборудования, структура дисков, проверка EFI и журналы загрузки. в настройках можно сменить язык, настроить анимацию, ширину меню и историю сканирования. расширенный режим показывает имена полей, идентификаторы дисков и доступные точки монтирования. анимацию и прозрачность можно отключить.

### возможности и работа с данными

- **USB.** найдите порты, подключите устройство, обновите карту и отфильтруйте изменения. сохраните подписи или экспортируйте личный plist в reports. карта описывает обнаруженные порты. устанавливать её как kext нельзя.
- **ACPI.** откройте AML или DAT до 4 МиБ либо выберите AML из импортированной EFI. сравните заголовки, длину, контрольную сумму и SHA-256 двух последних таблиц.
- **kext.** [подготовьте обновление](docs/releases/2.0.0-alpha.2.md) из поддерживаемого архива RELEASE. сверьте список изменений перед созданием резервной и рабочей копий.
- **конструктор EFI.** импортируйте папку с OC/config.plist. установите нужный архив командой `bash scripts/validator.sh 1.0.8`, указав подходящую версию. проверьте состав и замечания, затем подтвердите создание резервной копии и кандидата в staging. конструктор добавляет только отсутствующие файлы OpenCore. конфигурацию, kext и ACPI нужно подготовить самостоятельно.

- **система.** запустите сканирование для проверки процессора, памяти, графики, звука, USB, PCI, сети и дисков. откройте снимок EFI для проверки загрузчика. у всех применимых проверок одинаковый вес. сеть, сон и обновления вынесены в отдельные разделы. в разделе сна доступны параметры питания, блокировки сна и события из открытого журнала.
- **EFI.** откройте папку с OC или BOOT либо импортируйте ZIP. раскройте папку на вкладке SHA-256, выберите файл для просмотра хеша и проверьте XML или бинарный plist. обратите внимание на отсутствующие файлы, зависимости и порядок загрузки kext, контрольные суммы AML. после внешних правок откройте снимок заново. у смонтированного раздела EFI проверьте родительский диск перед импортом или открытием в Finder.
- **конфигурация.** используйте поиск по словарям и массивам. изменяйте значения с сохранением типа, отменяйте и повторяйте правки. перед сохранением отдельного кандидата приложение проверит хеш предпросмотра и создаст резервную копию оригинала.
- **проверка.** для официальных релизов OpenCore 1.0.5 - 1.0.8 x64 доступна проверка через `ocvalidate`. команда `bash scripts/validator.sh all` в окружении разработки установит четыре версии в стандартное хранилище. приложение запускает только подходящую версию.
- **восстановление.** задайте название и комментарий к копии. после проверки можно просмотреть файлы, сравнить две копии, экспортировать ZIP или восстановить EFI в `staging`. архив содержит полную EFI с данными SMBIOS. храните его в закрытом доступе. успешная проверка не гарантирует загрузку.
- **загрузка.** откройте журнал до 32 МиБ. выберите сообщение в справочнике или введите запрос и нажмите return. на странице до 100 результатов. откройте второй журнал, чтобы сравнить все строки без учёта пустых строк и начальных меток времени. в разделе сна видны последние 50 совпадений. кнопка **очистить журналы** освобождает данные в памяти, сохраняя исходные файлы.

### архитектура и приватность

интерфейс на React и TypeScript обращается к ядру на Rust через Tauri. ядро читает sysctl, system_profiler, diskutil и отдельные поля NVRAM. в SQLite хранятся настройки, история и сведения о копиях. [устройство и ограничения](docs/architecture.md)

приложение обращается к GitHub при ручной проверке релизов. сводки TXT остаются на компьютере. в копиях и журналах встречаются идентификаторы. проверьте их перед публикацией.

### разработка

установите Xcode Command Line Tools, Node 24, стабильный Rust, rustfmt и clippy. клонируйте проект в каталог `workspace` внутри `evytools`. из корня репозитория в отдельном терминале выполните [команды сборки и запуска](#development). при использовании rustup после подключения окружения выполните `rustup default stable` и `rustup component add rustfmt clippy` для изолированной установки.

### планы и лицензия

ближайшие задачи по проверкам, мониторингу и восстановлению собраны в [плане разработки](docs/roadmap.md). [история изменений](changelog.md).

автор [evyrel](https://github.com/evyrel) · [MIT](LICENSE) · [лицензии зависимостей](resources/notices.txt)
