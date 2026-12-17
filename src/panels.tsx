import { useState, type ReactNode } from "react";
import * as I from "./icons";
import * as M from "./model";
import { copy } from "./locales";
import { Row, Section, type T } from "./widgets";

export function SidebarItem({
  Icon,
  label,
  active,
  gap,
  onClick,
}: {
  Icon: typeof I.Cpu;
  label: string;
  active: boolean;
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
      <Icon weight="fill" size={19} />
      <span>{label}</span>
    </button>
  );
}
export function ToolButton({
  tool,
  disabled,
}: {
  tool: [typeof I.Cpu, string, () => void];
  disabled: boolean;
}) {
  const [Icon, label, click] = tool;
  return (
    <button disabled={disabled} title={label} onClick={click}>
      <Icon size={23} weight="fill" />
      {label}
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
    scan: t("hardware scan", "сканирование"),
    efi: t("imported efi", "импорт efi"),
    backup: t("backup saved", "создана копия"),
    restore: t("restored copy", "восстановлена копия"),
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
                      ? t("groups / entries", "группы / записи")
                      : t("files / findings", "файлы / замечания")}{" "}
                    · {value}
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
  machine,
  t,
  open,
}: {
  machine?: M.Machine;
  t: T;
  open: () => void;
}) {
  const partitions = machine?.disks?.filter((d) => d.format === "EFI");
  return (
    <Section
      title={t("efi partitions", "разделы efi")}
      tools={
        <button onClick={open} className="link">
          {t("disk map", "карта дисков")} <I.CaretRight />
        </button>
      }
    >
      {partitions?.length ? (
        partitions.map((d) => (
          <Row
            name={
              <>
                <I.HardDrive weight="fill" />
                {d.parent} / {d.id}
              </>
            }
            key={d.id}
          >
            {M.size(d.bytes)}
            <small>
              {d.mounted
                ? t("mounted", "подключён")
                : t("unmounted", "не подключён")}
            </small>
          </Row>
        ))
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
  t,
}: {
  items: M.Review["kexts"];
  versions?: Record<string, string | null>;
  t: T;
}) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>kext</th>
            <th>{t("installed", "в снимке")}</th>
            <th>{t("dependencies", "зависимости")}</th>
            <th>{t("enabled", "включён")}</th>
            <th>{t("latest", "релиз")}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((k) => (
            <tr key={k.name}>
              <td>
                {k.name}
                <small>{k.id}</small>
              </td>
              <td>
                {k.version || "-"}
                <small>
                  {k.arch} {k.min}
                </small>
              </td>
              <td>{k.deps.join(", ") || "-"}</td>
              <td>
                {k.enabled == null
                  ? "-"
                  : k.enabled
                    ? t("yes", "да")
                    : t("no", "нет")}
              </td>
              <td>
                {versions?.[
                  k.name
                    .split("/")
                    .pop()!
                    .replace(/\.kext$/, "")
                ] || "-"}
              </td>
            </tr>
          ))}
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
  status: (b?: boolean) => ReactNode;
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
          t("all", "все"),
          t("failed", "замечания"),
          t("unknown", "нет данных"),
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
        .filter(([, b]) => !filter || (filter === 1 ? b === false : b == null))
        .map(([key, b, source]) => (
          <details className="check" key={key}>
            <summary>
              <span>{key}</span>
              <span className={b == null ? "" : b ? "good" : "warn"}>
                {status(b)}
              </span>
            </summary>
            <div className="evidence">
              <div>
                <code>{source || key}</code>
                <p>
                  {b === false
                    ? key === "SMART"
                      ? t(
                          "a drive reports a failure. back up important data.",
                          "диск сообщает о сбое. сохраните важные данные.",
                        )
                      : t(
                          "review the reported value or missing files before making changes.",
                          "перед изменениями проверьте значение или отсутствующие файлы.",
                        )
                    : b
                      ? t(
                          "the local check passed.",
                          "локальная проверка пройдена.",
                        )
                      : t(
                          "insufficient data. excluded from the score.",
                          "данных недостаточно. проверка исключена из оценки.",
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
      {filter === 2 && tests.every(([, b]) => b != null) && (
        <p>{t(...copy.noEntries)}</p>
      )}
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
        aria-label={t("scan options", "параметры сканирования")}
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
