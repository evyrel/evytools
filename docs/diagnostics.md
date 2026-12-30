# interpreting evytools measurements

## health and coverage

Every applicable check contributes one point. Open diagnostics to see the evidence for each result. Health is rounded to the nearest integer using 100 × passed / applicable. The score requires a full hardware scan and a result for every applicable check. A quick scan or an unknown result switches the strip to coverage, expressed as known / applicable. An absent optional feature only drops out of the denominator after a valid configuration establishes context.

| check | evidence | limits |
| --- | --- | --- |
| architecture and macOS | x86_64 and macOS major version at least 12, one check each | platform requirements only |
| SMART | diskutil status across physical disks | unreported status prevents a clean result |
| EFI and OpenCore | presence of BOOT/BOOTx64.efi and OC/OpenCore.efi, one check each | presence cannot prove bootability |
| config.plist | local parser and structural rules | use matching ocvalidate for the version-specific schema |
| ACPI | imported table checksums | runtime ACPI behavior is outside the test |
| kext | local dependency, entry and file findings | minimum OS and numeric release comparisons are supplemental |
| OC/Add | missing and duplicate findings | tests the selected snapshot only |

The observed data panel separates inventory and imported log counts from scored checks. A missing temperature source, a system profiler record or an isolated boot message cannot establish a critical fault. No temperature contributes to the current score. No universal thermal threshold is assumed. The host and the selected EFI may describe different machines.

## how to read the dials

- CPU uses the difference between two Mach tick samples. Counter resets and missing intervals restart sampling.
- GPU uses the largest available IOAccelerator utilization counter. Temperature uses the highest integer Temperature(C) reading from 1 to 150 °C. The two peaks can come from different GPUs. CPU temperature uses AppleSMC TC0D when available. The UI rounds signed sp78 readings from 1 to 125 °C to whole degrees. This range filters invalid readings and does not define a safe operating limit.
- RAM is an estimate based on anonymous, wired and compressed pages. Check memory pressure and swap on the hardware page.
- Storage shows the fraction of the selected volume (system Data by default) unavailable to the current account. APFS shared allocation can include other volumes. The SSD label requires a positive SolidState property.
- The report export contains a scan summary, issue codes and backup counts. Review it locally before sharing. Log contents and serial numbers are excluded.

## как читать результаты

Каждая применимая проверка даёт один балл. Процент равен доле успешных проверок с округлением до целого. При быстрой проверке или неизвестном результате индикатор показывает охват. Например, 2/9 означает, что известны два результата из девяти. Откройте индикатор, чтобы увидеть источники и замечания.

Список устройств, число строк журнала и недоступные температуры не влияют на баллы. Наличие файлов не гарантирует успешную загрузку. Импортированная EFI может относиться к другому компьютеру. Для проверки схемы нужен ocvalidate подходящей версии.

CPU показывает загрузку между двумя замерами. GPU показывает пиковую загрузку среди доступных счётчиков. Температура GPU берётся отдельно из максимального целого показания Temperature(C) в диапазоне от 1 до 150 °C. Для CPU используется AppleSMC TC0D. Показания sp78 в диапазоне от 1 до 125 °C округляются до целого. Это фильтр ошибочных значений. Допустимая рабочая температура зависит от процессора. RAM оценивается по страницам памяти. Шкала диска учитывает место, недоступное текущему пользователю на выбранном томе (по умолчанию Data), включая общее пространство APFS. Метка SSD появляется только при подтверждении типа носителя системой.
