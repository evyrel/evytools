export const logGuide = [
  [
    "panic(",
    "Look for the first panic message and the backtrace. Compare the listed extensions with the previous boot.",
    "Найдите первое сообщение panic и стек вызовов. Сравните указанные расширения с предыдущей загрузкой.",
  ],
  [
    "ACPI Error",
    "Compare the object path with the enabled tables in ACPI | Add. Check their headers before changing the configuration.",
    "Сопоставьте путь объекта с включёнными таблицами в ACPI | Add. Проверьте заголовки до изменения конфигурации.",
  ],
  [
    "AE_ALREADY_EXISTS",
    "Search for the same object name in earlier ACPI messages. Check for repeated entries in ACPI | Add.",
    "Найдите имя объекта в предыдущих сообщениях ACPI. Проверьте, нет ли повторяющихся записей в ACPI | Add.",
  ],
  [
    "AE_NOT_FOUND",
    "Locate the missing name and check which tables were loaded before this message.",
    "Найдите отсутствующее имя и проверьте, какие таблицы загрузились до этого сообщения.",
  ],
  [
    "OCB: LoadImage failed",
    "Identify the selected boot entry and compare its path with the EFI snapshot. Keep the complete status value.",
    "Определите выбранный пункт загрузки и сравните его путь со снимком EFI. Сохраните полный код состояния.",
  ],
  [
    "OC: Driver",
    "Check the driver name, path and enabled flag in UEFI | Drivers. Compare with the imported files.",
    "Проверьте имя, путь и флаг включения драйвера в UEFI | Drivers. Сверьте с импортированными файлами.",
  ],
  [
    "kext",
    "Compare the bundle identifier, dependencies and load order with Kernel | Add.",
    "Сверьте идентификатор пакета, зависимости и порядок загрузки с Kernel | Add.",
  ],
  [
    "Still waiting for root device",
    "Check whether the target disk appears in the disk inspector. For a USB drive compare the observed port across scans.",
    "Проверьте, виден ли целевой диск в инспекторе. Для USB-накопителя сравните порт до и после подключения.",
  ],
  [
    "Wake reason",
    "Read the preceding sleep event and the next wake event together. Compare the sequence with another log.",
    "Сопоставьте предыдущее событие сна со следующим пробуждением. Сравните последовательность с другим журналом.",
  ],
  [
    "timeout",
    "Compare the preceding operation with a successful boot. Look for repeated requests and the first missing response.",
    "Сравните предшествующую операцию с успешной загрузкой. Найдите повторные запросы и первый пропущенный ответ.",
  ],
] as const;
export function explain(line: string) {
  const lower = line.toLowerCase();
  return logGuide.find(([key]) => lower.includes(key.toLowerCase()));
}
