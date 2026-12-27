import type { Machine, Review, Log } from "./model";
import { Section, type T } from "./widgets";
import * as I from "./icons";

export function observations(
  m: Machine | undefined,
  r: Review | undefined,
  logs: Log[],
  t: T,
) {
  const devices = (key: string) => m?.groups[key]?.length;
  const displays = m?.groups.SPDisplaysDataType;
  const metal = displays?.filter(
    (v) => v.spdisplays_metal || v.spdisplays_mtlgpufamilysupport,
  ).length;
  const sections = r?.containers.filter(
    ([path]) => path.length === 1 && path[0] === "PlatformInfo",
  );
  const rows: [string, string, string | undefined, string, number][] = [
    [
      t("CPU topology", "Топология CPU"),
      "sysctl",
      m?.cores && m.threads ? m.cores + " / " + m.threads : undefined,
      t(
        "Physical cores and logical threads reported by macOS. Firmware can affect the counts.",
        "Физические ядра и логические потоки по данным macOS. Прошивка может влиять на числа.",
      ),
      4,
    ],
    [
      "RAM",
      "hw.memsize",
      Number(m?.ram) > 0 ? m?.ram + " B" : undefined,
      t(
        "Installed capacity does not test memory stability.",
        "Объём памяти не подтверждает её стабильность.",
      ),
      4,
    ],
    [
      "GPU · Metal",
      "SPDisplaysDataType",
      metal ? String(metal) : undefined,
      t(
        "Adapters reporting Metal metadata. Check the driver and displays before drawing conclusions about acceleration.",
        "Число адаптеров с данными Metal. Для оценки ускорения проверьте драйвер и дисплеи.",
      ),
      8,
    ],
    [
      "PCI",
      "SPPCIDataType",
      devices("SPPCIDataType")?.toString(),
      t(
        "Profiler records can omit devices. Compare with the hardware inventory.",
        "В списке могут отсутствовать устройства. Сверьте состав оборудования.",
      ),
      4,
    ],
    [
      t("Network", "Сеть"),
      "SPNetworkDataType",
      devices("SPNetworkDataType")?.toString(),
      t(
        "Interface records do not establish connectivity. Check the selected interface.",
        "Запись об интерфейсе не подтверждает связь. Проверьте выбранный интерфейс.",
      ),
      16,
    ],
    [
      "USB",
      "SPUSBDataType",
      devices("SPUSBDataType")?.toString(),
      t(
        "The device tree includes hubs. Rescan with a known device to identify a port.",
        "Дерево включает концентраторы. Повторите поиск с известным устройством для проверки порта.",
      ),
      6,
    ],
    [
      "SMBIOS",
      "PlatformInfo",
      sections?.[0]?.[1] === "dictionary"
        ? t("Section present", "Раздел найден")
        : undefined,
      t(
        "Only the configuration section is checked. No model match or serial validation is implied.",
        "Проверяется наличие раздела. Подбор модели и проверка серийных номеров не выполняются.",
      ),
      1,
    ],
    [
      t("Boot logs", "Загрузочные журналы"),
      "OpenCore",
      logs.length ? String(logs[0].total) : undefined,
      t(
        "Line count of the first imported log. Review event context before attributing a boot failure.",
        "Число строк первого журнала. Изучите контекст событий перед выводом о причине сбоя.",
      ),
      2,
    ],
  ];
  return rows;
}

export function Evidence({
  machine,
  review,
  logs,
  t,
  go,
}: {
  machine?: Machine;
  review?: Review;
  logs: Log[];
  t: T;
  go: (n: number) => void;
}) {
  return (
    <Section title={t("Observed data", "Наблюдения")}>
      <p>
        {t(
          "These observations are outside the score. Missing records can reflect a quick scan, limited access or an unopened file.",
          "Наблюдения не влияют на оценку. Данные могут отсутствовать из-за быстрой проверки, ограничений доступа или отсутствия файла.",
        )}
      </p>
      {observations(machine, review, logs, t).map(
        ([title, source, value, limit, page]) => (
          <details className="check" key={source}>
            <summary>
              <span>{title}</span>
              <span>{value ?? t("No data", "Нет данных")}</span>
            </summary>
            <div className="evidence">
              <div>
                <code>{source}</code>
                <p>
                  {value
                    ? t("Direct observation", "Прямое наблюдение")
                    : t("Unverified", "Не проверено")}{" "}
                  · {limit}
                </p>
              </div>
              <button onClick={() => go(page)}>
                {t("Inspect", "Открыть")}
                <I.ArrowUpRight />
              </button>
            </div>
          </details>
        ),
      )}
    </Section>
  );
}
