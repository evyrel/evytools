import * as I from "./icons";
import { Gauge, Health } from "./meters";
import { size, type Machine, type diagnose } from "./model";
import { useTelemetry } from "./telemetry";
import type { T } from "./widgets";
import { copy } from "./locales";

function ratio(used: number | undefined, total: number) {
  return used != null && total > 0 && used >= 0 && used <= total
    ? Math.round((100 * used) / total)
    : null;
}

export function Dashboard({
  machine,
  volume,
  report,
  interval,
  animate,
  go,
  t,
  version,
  openCore,
  scanning,
}: {
  machine?: Machine;
  volume: string;
  report: ReturnType<typeof diagnose>;
  interval: number;
  animate: boolean;
  go: (page: number) => void;
  t: T;
  version: string;
  openCore: () => void;
  scanning: boolean;
}) {
  const { data, history } = useTelemetry(interval, volume);
  const ssd = volume
    ? machine?.disks?.find((d) => d.id === volume)?.ssd
    : machine?.solid_state;
  const gpu = machine?.groups.SPDisplaysDataType?.filter((v) => v.sppci_model);
  const ram = Number(machine?.ram);
  const capacity = data?.capacity;
  const usage = t("Utilization", "Загрузка");
  const taken = t("Space used", "Занято");
  const unavailable = t("No reading", "Нет данных");
  const format = (bytes: number) => size(bytes).replace(".", t(".", ","));
  const devices: [
    typeof I.Cpu,
    string,
    string,
    number | null,
    string,
    string,
    number,
  ][] = [
    [
      I.Cpu,
      "CPU",
      machine?.cpu?.replace(/\(R\)|\(TM\)| CPU| @.*/g, "") || "N/A",
      history.at(-1) ?? null,
      data?.cpu_c == null ? usage : usage + " · " + data.cpu_c + " °C",
      data?.ticks.length === 4 ? t("Sampling", "Замер") : unavailable,
      4,
    ],
    [
      I.Monitor,
      "GPU",
      gpu?.length === 1
        ? gpu[0].sppci_model
        : gpu?.length
          ? t("Peak across GPUs", "Макс. по GPU")
          : "N/A",
      data?.gpu ?? null,
      data?.gpu_c == null ? usage : usage + " · " + data.gpu_c + " °C",
      t("No GPU counter", "Нет счётчика"),
      8,
    ],
    [
      I.Memory,
      "RAM",
      ram ? format(ram) : "N/A",
      ratio(data?.memory.used, ram),
      t("Used (est.)", "Занято ≈"),
      unavailable,
      4,
    ],
    [
      I.Database,
      ssd === true ? "SSD" : t("Storage", "Диск"),
      (volume || "Data") + (capacity ? " · " + format(capacity) : ""),
      ratio(
        capacity && data?.available != null
          ? capacity - data.available
          : undefined,
        Number(capacity),
      ),
      taken,
      unavailable,
      9,
    ],
  ];
  const actions: [typeof I.Cpu, string, string, () => void][] = [
    [
      I.FolderOpen,
      t("EFI Manager", "Менеджер EFI"),
      t("Partitions and files", "Разделы и файлы"),
      () => go(1),
    ],
    [
      I.Pulse,
      t("System Diagnostics", "Диагностика системы"),
      t("Checks and findings", "Проверки и замечания"),
      () => go(5),
    ],
    [I.Circuitry, "OpenCore", version, openCore],
    [
      I.PuzzlePiece,
      t("Kext Manager", "Менеджер kext"),
      t("Versions and dependencies", "Версии и зависимости"),
      () => go(3),
    ],
  ];
  return (
    <div className="deck">
      <div className="instruments">
        <Health
          t={t}
          score={scanning ? null : report.score}
          completed={report.known}
          total={report.applicable}
          onClick={() => go(5)}
          animate={animate}
        />
        {devices.map(([Icon, title, model, value, label, reason, page]) => (
          <button key={title} className="meter" onClick={() => go(page)}>
            <span className="socket">
              <Icon />
            </span>
            <span className="meter-title">{title}</span>
            <span className="meter-model" title={model}>
              {model}
            </span>
            <span className="details">{t(...copy.details)}</span>
            <Gauge
              value={value}
              label={label}
              reason={reason}
              animate={animate}
            />
          </button>
        ))}
      </div>
      <div className="shortcuts">
        {actions.map(([Icon, title, detail, click]) => (
          <button key={title} onClick={click}>
            <Icon />
            <span>
              {title}
              <small>{detail}</small>
            </span>
            <span className="next">
              <I.CaretRight />
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
