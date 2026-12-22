import { compareVersions } from "./OpenCore";
import { useState, type ReactNode } from "react";
import * as I from "./icons";
import * as M from "./model";
import { copy } from "./locales";
import { Row, Section, type T } from "./widgets";

export function SidebarItem({
  Icon,
  label,
  active,
  alert,
  gap,
  onClick,
}: {
  Icon: typeof I.Cpu;
  label: string;
  active: boolean;
  alert?: boolean;
  gap: boolean;
  onClick: () => void;
}) {
  return (
    <button
      title={label}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className={[active ? "active" : "", gap ? "break" : ""].join(" ")}
      onClick={onClick}
    >
      <Icon size={18} />
      <span>{label}</span>
      {alert && <I.WarningCircle className="indicator" weight="fill" />}
    </button>
  );
}
export function Events({
  past,
  t,
}: {
  past: [number, string, string][];
  t: T;
}) {
  const labels: Record<string, string> = {
    scan: t("Hardware scan", "Сканирование"),
    efi: t("Imported EFI", "Импорт EFI"),
    backup: t("Backup saved", "Создана копия"),
    stage: t("Working copy saved", "Рабочая копия создана"),
    restore: t("Restored copy", "Восстановлена копия"),
  };
  return (
    <div className="events">
      {past.length === 0 ? (
        <p>{t(...copy.noEntries)}</p>
      ) : (
        past.map(([time, kind, value], i) => {
          const Icon =
            kind === "scan" ? I.Scan : kind === "efi" ? I.HardDrive : I.Archive;
          const date = new Date(time * 1000);
          return (
            <div key={i} className="event">
              <Icon size={17} weight="fill" />
              <span>
                {labels[kind] ?? kind}
                {(kind === "scan" || kind === "efi") && (
                  <small>
                    {kind === "scan"
                      ? t("Groups | entries", "Группы | записи")
                      : t("Files | findings", "Файлы | замечания")}{" "}
                    · {value.replace(/^(\d+) \/ (\d+)$/, "$1 | $2")}
                  </small>
                )}
              </span>
              <time title={date.toLocaleString()}>
                {date.toLocaleTimeString(undefined, {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </time>
            </div>
          );
        })
      )}
    </div>
  );
}

type Branch = { folders: Map<string, Branch>; files: [string, string][] };
const branch = (): Branch => ({ folders: new Map(), files: [] });
function Nodes({ node, expand }: { node: Branch; expand: boolean }) {
  return (
    <div className="nodes">
      {Array.from(node.folders, ([name, child]) => (
        <details key={name} open={expand || name === "OC"}>
          <summary>
            <I.FolderOpen weight="fill" />
            {name}
          </summary>
          <Nodes node={child} expand={expand} />
        </details>
      ))}
      {node.files.map(([name, digest]) => (
        <details key={name}>
          <summary>
            <I.FileText weight="fill" />
            {name}
          </summary>
          <code>{digest}</code>
        </details>
      ))}
    </div>
  );
}
export function FileTree({
  files,
  term,
}: {
  files: Record<string, string>;
  term: string;
}) {
  const root = branch();
  for (const [path, digest] of Object.entries(files)) {
    if (!path.toLowerCase().includes(term.trim().toLowerCase())) continue;
    const parts = path.split("/"),
      file = parts.pop()!;
    let node = root;
    for (const name of parts.slice(0, 48)) {
      if (!node.folders.has(name)) node.folders.set(name, branch());
      node = node.folders.get(name)!;
    }
    node.files.push([[...parts.slice(48), file].join("/"), digest]);
  }
  return (
    <div className="tree">
      <Nodes node={root} expand={!!term} />
    </div>
  );
}
export function Volumes({
  owned,
  mount,
  machine,
  t,
  open,
  select,
  busy,
  advanced,
}: {
  machine?: M.Machine;
  owned: string[];
  mount: (disk: NonNullable<M.Machine["disks"]>[number]) => void;
  t: T;
  open: () => void;
  select: (
    disk: NonNullable<M.Machine["disks"]>[number],
    finder: boolean,
  ) => void;
  busy: boolean;
  advanced: boolean;
}) {
  const [pending, confirm] = useState("");
  const partitions = machine?.disks?.filter((d) => d.format === "EFI");
  return (
    <Section
      title={t("EFI partitions", "Разделы EFI")}
      tools={
        <button className="link" onClick={open}>
          {t("Disk map", "Карта дисков")}
          <I.CaretRight />
        </button>
      }
    >
      <p>
        {t(
          "Identify the disk by its model and size. Import a mounted partition or select an extracted folder below.",
          "Сверьте модель и размер диска. Импортируйте подключённый раздел или выберите готовую папку ниже.",
        )}
      </p>
      {partitions?.length ? (
        partitions.map((d) => {
          const parent = machine?.disks?.find((x) => x.id === d.parent);
          const key = [d.id, d.parent, d.uuid, d.mounted].join("/");
          const allowed =
            parent?.physical === true &&
            d.uuid.length === 36 &&
            (!d.mounted || owned.includes(d.uuid));
          const action = d.mounted
            ? t("Unmount", "Отключить")
            : t("Mount read-only", "Только чтение");
          const available = d.mounted && !!d.uuid && !!d.mount;
          return (
            <Row
              key={d.id}
              name={
                <>
                  <I.HardDrive size={24} weight="fill" />
                  <div>
                    <b>{parent?.model || d.parent}</b>
                    <small>
                      {[
                        d.parent,
                        M.size(parent?.bytes),
                        parent?.external == null
                          ? ""
                          : parent.external
                            ? t("External", "Внешний")
                            : t("Internal", "Внутренний"),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                    {advanced && (
                      <small>
                        {d.uuid} {d.mount}
                      </small>
                    )}
                  </div>
                </>
              }
            >
              <div>
                {d.id} · {M.size(d.bytes)} {d.fs && " · " + d.fs}
                <small>
                  {d.mounted
                    ? t("Mounted", "Подключён")
                    : t("Unmounted", "Не подключён")}
                </small>
              </div>
              {allowed &&
                (pending === key ? (
                  <div className="mount-confirm">
                    <small>
                      {action} · {d.id} · {M.size(d.bytes)}
                    </small>
                    <button
                      disabled={busy}
                      onClick={() => {
                        confirm("");
                        mount(d);
                      }}
                    >
                      {t("Confirm", "Подтвердить")}
                    </button>
                    <button onClick={() => confirm("")}>
                      {t(...copy.cancel)}
                    </button>
                  </div>
                ) : (
                  <button disabled={busy} onClick={() => confirm(key)}>
                    {action}
                  </button>
                ))}
              {available && (
                <>
                  <button disabled={busy} onClick={() => select(d, true)}>
                    Finder
                  </button>
                  <button disabled={busy} onClick={() => select(d, false)}>
                    {t("Import", "Импорт")}
                  </button>
                </>
              )}
            </Row>
          );
        })
      ) : (
        <p>{partitions ? t(...copy.noEntries) : t(...copy.notChecked)}</p>
      )}
      <p>{t(...copy.theActiveBootPartitionIsUnknown)}</p>
    </Section>
  );
}
export function KextTable({
  items,
  versions,
  os,
  t,
}: {
  items: M.Review["kexts"];
  os?: string;
  versions?: Record<string, string | null>;
  t: T;
}) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>kext</th>
            <th>{t("Installed", "В снимке")}</th>
            <th>{t("Dependencies", "Зависимости")}</th>
            <th>{t("Enabled", "Включён")}</th>
            <th>{t("Latest", "Релиз")}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((k) => {
            const latest =
              versions?.[
                k.name
                  .split("/")
                  .pop()!
                  .replace(/\.kext$/, "")
              ];
            const order = compareVersions(k.version, latest ?? undefined);
            const minimum = compareVersions(os, k.min);
            return (
              <tr key={k.name}>
                <td>
                  {k.name}
                  <small>{k.id}</small>
                </td>
                <td>
                  {k.version || "-"}
                  <small>
                    {k.arch} {k.min && "macOS ≥ " + k.min}
                  </small>
                  <small>
                    {minimum === null
                      ? t("Minimum unknown", "Минимум неизвестен")
                      : minimum < 0
                        ? t("Below minimum", "Ниже минимума")
                        : t("Minimum met", "Минимум соблюдён")}
                  </small>
                </td>
                <td>{k.deps.join(", ") || "-"}</td>
                <td>
                  {k.enabled == null
                    ? "-"
                    : k.enabled
                      ? t("Yes", "Да")
                      : t("No", "Нет")}
                </td>
                <td>
                  {latest || "N/A"}
                  <small>
                    {order === null
                      ? t("Not compared", "Нет сравнения")
                      : order < 0
                        ? t("Newer release", "Есть обновление")
                        : order > 0
                          ? t("Local version ahead", "Локальная версия новее")
                          : t("Same version", "Версии совпадают")}
                  </small>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
export function Checks({
  tests,
  t,
  status,
  go,
}: {
  tests: ReturnType<typeof M.diagnose>["tests"];
  t: T;
  status: (b?: boolean | null) => ReactNode;
  go: (p: number) => void;
}) {
  const [filter, select] = useState(0);
  const targets: Record<string, number> = {
    architecture: 4,
    macOS: 4,
    SMART: 9,
    ACPI: 10,
    kext: 3,
  };
  return (
    <>
      <div className="tabs">
        {[
          t("All", "Все"),
          t("Failed", "Замечания"),
          t("Unknown", "Нет данных"),
          t("Not applicable", "Неприменимо"),
        ].map((label, i) => (
          <button
            key={i}
            aria-pressed={i === filter}
            className={i === filter ? "active" : ""}
            onClick={() => select(i)}
          >
            {label}
          </button>
        ))}
      </div>
      {tests
        .filter(
          ([, b]) =>
            !filter ||
            (filter === 1
              ? b === false
              : filter === 2
                ? b === undefined
                : b === null),
        )
        .map(([key, b, source]) => (
          <details className="check" key={key}>
            <summary>
              <span>
                {key === "architecture"
                  ? t("Architecture", "Архитектура")
                  : key}
              </span>
              <span className={b == null ? "" : b ? "good" : "warn"}>
                {status(b)}
              </span>
            </summary>
            <div className="evidence">
              <div>
                <code>{source || key}</code>
                <p>
                  {b === null
                    ? t(
                        "No matching files in this configuration.",
                        "В этой конфигурации нет таких файлов.",
                      )
                    : b === false
                      ? key === "SMART"
                        ? t(
                            "A drive reports a failure. Back up important data.",
                            "Диск сообщает о сбое. Сохраните важные данные.",
                          )
                        : t(
                            "Review the reported value or missing files before making changes.",
                            "Перед изменениями проверьте значение или отсутствующие файлы.",
                          )
                      : b
                        ? t(
                            "The local check passed.",
                            "Локальная проверка пройдена.",
                          )
                        : t(
                            "Insufficient data for the final score.",
                            "Недостаточно данных для итоговой оценки.",
                          )}
                </p>
              </div>
              <button onClick={() => go(targets[key] ?? 1)}>
                {t(...copy.details)}
                <I.ArrowUpRight />
              </button>
            </div>
          </details>
        ))}
      {filter === 1 && !tests.some(([, b]) => b === false) && (
        <p>{t(...copy.noFindingsFromLocalRules)}</p>
      )}
      {filter >= 2 &&
        tests.every(([, b]) =>
          filter === 2 ? b !== undefined : b !== null,
        ) && <p>{t(...copy.noEntries)}</p>}
    </>
  );
}

export function ScanMenu({
  t,
  scan,
  busy,
}: {
  t: T;
  scan: (full?: boolean) => void;
  busy: boolean;
}) {
  const [open, toggle] = useState(false);
  const run = (full: boolean) => {
    toggle(false);
    scan(full);
  };
  return (
    <div
      className="scan-menu"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) toggle(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") toggle(false);
      }}
    >
      <button
        className="refresh"
        disabled={busy}
        onClick={() => run(true)}
        onContextMenu={(e) => {
          e.preventDefault();
          toggle(true);
        }}
      >
        <I.ArrowClockwise />
        {t(...copy.rescan)}
      </button>
      <button
        className="choice"
        aria-label={t("Scan options", "Параметры сканирования")}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={busy}
        onClick={() => toggle(!open)}
      >
        <I.CaretDown />
      </button>
      {open && (
        <div role="menu" onMouseDown={(e) => e.preventDefault()}>
          <button autoFocus role="menuitem" onClick={() => run(false)}>
            <I.Pulse />
            {t(...copy.quickScan)}
          </button>
          <button role="menuitem" onClick={() => run(true)}>
            <I.Scan />
            {t(...copy.scanHardware)}
          </button>
        </div>
      )}
    </div>
  );
}
