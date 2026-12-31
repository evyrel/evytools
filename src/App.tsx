import { KextUpdate, updatePlan } from "./KextUpdate";
import { Evidence } from "./Evidence";
import { OpenCore } from "./OpenCore";
import { Dashboard } from "./Dashboard";
import { Field } from "./Field";
import {
  Mapper,
  Builder,
  Tables,
  useWorkbench,
  assembly,
  header,
  type WorkAction,
} from "./Workbench";
import { PlistEditor } from "./PlistEditor";
import { Backups, type BackupAction } from "./Backups";
import {
  Checks,
  Events,
  FileTree,
  KextTable,
  SidebarItem,
  ScanMenu,
  Volumes,
} from "./panels";
import { fieldLabels } from "./fields";
import { copy } from "./locales";
import { useEffect, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";
import { useReducedMotion } from "./useReducedMotion";
import * as I from "./icons";
import * as M from "./model";
import { articles, messages, names } from "./locales";
import {
  Section,
  Row,
  GPUReadings,
  Monitor,
  Logs,
  Guide,
  type T,
} from "./widgets";
const icons = [
  I.HouseSimple,
  I.HardDrive,
  I.TerminalWindow,
  I.Stack,
  I.Cpu,
  I.Pulse,
  I.Usb,
  I.SpeakerHigh,
  I.Monitor,
  I.HardDrives,
  I.Circuitry,
  I.Memory,
  I.Archive,
  I.Wrench,
  I.BookOpen,
  I.GearSix,
  I.Network,
  I.Moon,
  I.CloudArrowDown,
];
const defaults: M.Prefs = {
  ru: navigator.language.startsWith("ru"),
  glass: true,
  compact: false,
  advanced: false,
  motion: true,
  interval: 5,
  history: true,
  metrics: false,
  dense: false,
  large: false,
  dim: false,
};
const strings = z.array(z.string());
const updates = z.record(z.string(), z.string().nullable());
const history = z.array(z.tuple([z.number(), z.string(), z.string()]));
type Action =
  | { kind: "kextUpdate"; digest?: string }
  | {
      kind:
        | "start"
        | "storage"
        | "folder"
        | "zip"
        | "compare"
        | "validate"
        | "backups"
        | "report"
        | "log"
        | "clearLog"
        | "updates"
        | "database"
        | "history";
    }
  | { kind: "mount"; id: string; parent: string; uuid: string; mount: boolean }
  | { kind: "scan"; full: boolean }
  | { kind: "settings"; prefs: M.Prefs }
  | WorkAction
  | BackupAction
  | { kind: "preview"; edits: M.Edit[] }
  | {
      kind: "partition";
      id: string;
      parent: string;
      uuid: string;
      finder: boolean;
    }
  | { kind: "reveal"; area: "backups" | "reports" | "staging" }
  | { kind: "stage"; edits: M.Edit[]; digest: string };
export function App() {
  const work = useWorkbench();
  const [p, set] = useState(defaults),
    [page, nav] = useState(0),
    [busy, working] = useState(""),
    [notice, tell] = useState(""),
    [bad, error] = useState(false),
    [root, store] = useState("");
  const [plan, setPlan] = useState<z.infer<typeof updatePlan>>();
  const [volume, monitorVolume] = useState("");
  const [m, system] = useState<M.Machine>(),
    [r, review] = useState<M.Review>(),
    [backups, list] = useState<string[]>([]),
    [logs, log] = useState<M.Log[]>([]);
  const [q, filter] = useState(""),
    [palette, search] = useState(false),
    [term, find] = useState(""),
    [versions, versionsSet] = useState<z.infer<typeof updates>>(),
    [past, show] = useState<z.infer<typeof history>>([]);
  const [diff, compare] = useState<Record<string, string>>(),
    [result, validate] = useState<z.infer<typeof M.validation>>(),
    [stage, staged] = useState<z.infer<typeof M.candidate>>();
  const [edits, change] = useState<M.Edit[]>([]),
    [redo, revert] = useState<M.Edit[]>([]),
    [tab, select] = useState(0),
    [target, aim] = useState(15);
  const [draft, updateDraft] = useState<M.Preview>();
  const [manifest, inspect] = useState<M.Manifest>();
  const [comparison, setComparison] = useState<{
    left: string;
    right: string;
    files: Record<string, string>;
  }>();
  const reduced = useReducedMotion();
  const [welcome, introduce] = useState(false);
  const [expanded, expand] = useState(false);
  const [owned, setOwned] = useState<string[]>([]);
  const [safe, safety] = useState(false);
  const t: T = (en, ru) => (p.ru ? ru : en);
  const name = (i: number) => t(...(names[i] as readonly [string, string]));
  const msg = (key: string) => t(...(messages[key] ?? messages.failed));
  const unknown = t(...copy.notChecked),
    empty = t(...copy.noEntries),
    ok = t(...copy.verified),
    advanced = p.advanced;
  const go = (n: number) => {
    if ([8, 7, 16, 6, 9, 17, 12, 18, 13].includes(n)) expand(true);
    nav(n);
    filter("");
    search(false);
    find("");
  };
  async function run(
    action: Action,
    nextRedo: M.Edit[] = [],
  ): Promise<boolean> {
    const kind = action.kind;
    if (kind === "scan") {
      system(undefined);
      monitorVolume("");
    }
    working(kind);
    tell("");
    error(false);
    try {
      const data = await invoke("run", { action });
      switch (kind) {
        case "start":
        case "storage": {
          const v = M.start.parse(data);
          set(v.prefs ?? defaults);
          store(v.path);
          work.reset();
          list(v.backups);
          inspect(undefined);
          setComparison(undefined);
          revert([]);
          system(undefined);
          monitorVolume("");
          setPlan(undefined);
          review(undefined);
          show([]);

          log([]);
          change([]);
          updateDraft(undefined);
          validate(undefined);
          staged(undefined);
          compare(undefined);
          go(v.page);
          introduce(v.fresh);
          if (!v.fresh) await run({ kind: "scan", full: true });
          break;
        }
        case "mount":
          if (action.kind === "mount")
            setOwned((old) =>
              action.mount
                ? [...old.filter((v) => v !== action.uuid), action.uuid]
                : old.filter((v) => v !== action.uuid),
            );
          await run({ kind: "scan", full: true });
          break;
        case "scan":
          system(M.machine.parse(data));
          break;
        case "folder":
        case "partition":
        case "zip":
          if (action.kind === "partition" && action.finder) break;
          setPlan(undefined);
          review(M.review.parse(data));
          work.setPlan(undefined);
          work.setTables([]);
          compare(undefined);
          validate(undefined);
          staged(undefined);
          change([]);
          updateDraft(undefined);
          revert([]);
          select(tab === 4 ? 4 : 0);
          go(1);
          break;
        case "usbScan":
          work.scan(data);
          break;
        case "usbMap":
          tell(
            action.export
              ? t(...copy.savedToReports) + " | " + z.string().parse(data)
              : t("Port labels saved", "Подписи портов сохранены"),
          );
          break;
        case "acpi": {
          const result = header.parse(data);
          work.setTables((old) => [result, ...old.slice(0, 1)]);
          break;
        }
        case "kextUpdate":
          setPlan(updatePlan.parse(data));
          break;
        case "assemble": {
          const result = assembly.parse(data);
          work.setPlan(result);
          if (result[1])
            tell(
              t("Built in staging", "Собрано в staging") + " | " + result[1][1],
            );
          break;
        }
        case "backups":
          list(strings.parse(data));
          break;
        case "backup":
          list((old) => [String(data), ...old]);
          tell(t(...copy.verifiedBackupSaved) + " · " + data);
          break;
        case "restore":
          tell(t(...copy.restoredToStaging) + " | " + data);
          break;
        case "snapshot":
          inspect(M.manifest.parse(data));
          setComparison(undefined);
          break;
        case "compareBackups":
          setComparison({
            left: action.left,
            right: action.right,
            files: z.record(z.string(), z.string()).parse(data),
          });
          break;
        case "exportBackup":
          tell(t(...copy.savedToReports) + " | " + z.string().parse(data));
          break;
        case "preview":
          updateDraft(M.preview.parse(data));
          change(action.edits);
          revert(nextRedo);
          staged(undefined);
          break;
        case "verify":
          tell(ok + " · " + action.id);
          break;
        case "database":
          tell(t(...copy.databaseCopyVerified));
          break;
        case "settings":
          set(action.prefs);
          break;
        case "report":
          tell(t(...copy.savedToReports) + " | " + data);
          break;
        case "clearLog":
          log([]);
          break;
        case "log": {
          const v = M.trace.parse(data);
          log((old) => [v, ...old].slice(0, 2));
          if (page !== 17) go(2);
          break;
        }
        case "updates":
          versionsSet(updates.parse(data));
          if (page !== 3) go(18);
          break;
        case "history":
          show(history.parse(data));
          break;
        case "compare":
          compare(z.record(z.string(), z.string()).parse(data));
          select(3);
          go(1);
          break;
        case "validate":
          validate(M.validation.parse(data));
          select(0);
          go(1);
          break;
        case "stage":
          staged(M.candidate.parse(data));

          break;
      }
      return true;
    } catch (e) {
      if (kind === "kextUpdate") setPlan(undefined);
      if (kind === "assemble") work.setPlan(undefined);
      if (kind === "snapshot" || kind === "restore" || kind === "exportBackup")
        inspect(undefined);
      if (kind === "compareBackups") {
        inspect(undefined);
        setComparison(undefined);
      }
      if (e !== "cancel") {
        const key = String(e);
        if (key === "storage" || key === "offline") store("");
        tell(key);
        error(true);
      }
      return false;
    } finally {
      if (
        kind === "stage" ||
        ((action.kind === "assemble" || action.kind === "kextUpdate") &&
          action.digest)
      ) {
        try {
          list(
            strings.parse(await invoke("run", { action: { kind: "backups" } })),
          );
        } catch {
          error(true);
          tell("failed");
        }
      }
      working("");
    }
  }
  useEffect(() => {
    void run({ kind: "start" });
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!document.querySelector('[role="dialog"]')) search(true);
        find("");
      }
      if (e.key === "Escape") {
        search(false);
        safety(false);
        introduce(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    document.documentElement.lang = p.ru ? "ru" : "en";
  }, [p.ru]);
  useEffect(() => {
    if (!root || busy) return;
    const timer = window.setTimeout(() => {
      void invoke("run", { action: { kind: "page", index: page } }).catch(
        () => {},
      );
    }, 450);
    return () => clearTimeout(timer);
  }, [root, page, busy]);
  const save = (o: Partial<M.Prefs>) =>
    void run({ kind: "settings", prefs: { ...p, ...o } });
  const scan = (full = true) => void run({ kind: "scan", full });
  const open = () => void run({ kind: "folder" });
  const openLog = () => void run({ kind: "log" });
  const reveal = (area: "backups" | "reports" | "staging") => (
    <button onClick={() => run({ kind: "reveal", area })}>
      <I.ArrowSquareOut />
      Finder ·{" "}
      {area === "backups"
        ? name(12)
        : area === "reports"
          ? t("Reports", "Отчёты")
          : t("Working copies", "Рабочие копии")}
    </button>
  );
  const d = M.diagnose(m, r);
  const gpu = m?.groups.SPDisplaysDataType?.find((x) => x.sppci_model);
  const metal = gpu?.spdisplays_mtlgpufamilysupport || gpu?.spdisplays_metal;
  const oc = (r ? r.version : m?.nvram?.["opencore-version"]) || unknown;
  const searchBox = (
    <input
      type="search"
      value={q}
      placeholder={t(...copy.filter)}
      onChange={(e) => filter(e.target.value)}
    />
  );
  const matches = (s: string) =>
    s.toLowerCase().includes(q.trim().toLowerCase());
  const pick = (
    <div className="buttons">
      <button className="primary" onClick={open}>
        <I.FolderOpen />
        {t(...copy.openEfi)}
      </button>
      <button onClick={() => run({ kind: "zip" })}>ZIP</button>
    </div>
  );
  const hint = (s: string) => !advanced && <p className="hint">{s}</p>;
  const ImportIcon =
    page === 3 ? I.Stack : page === 10 ? I.Circuitry : I.FolderOpen;
  const prompt = (
    <div className="empty">
      <ImportIcon size={44} weight="fill" />
      <h2>{msg("efi")}</h2>
      <p>
        {page === 3
          ? t(
              "Inspect versions, load order and dependencies in OC/Kexts.",
              "Проверьте версии, порядок загрузки и зависимости в OC/Kexts.",
            )
          : page === 10
            ? t(
                "Inspect table signatures, lengths and checksums in OC/ACPI.",
                "Проверьте сигнатуры, размеры и контрольные суммы таблиц в OC/ACPI.",
              )
            : t(...copy.theSourceStaysReadOnlyChoose)}
      </p>
      {pick}
    </div>
  );
  const findings = (items: M.Review["issues"]) =>
    items.length ? (
      items.map(([k, v], i) => (
        <Row
          key={i}
          name={
            <>
              <I.WarningCircle />
              {msg(k)}
            </>
          }
        >
          <code>{v}</code>
        </Row>
      ))
    ) : (
      <p>{t(...copy.noFindingsFromLocalRules)}</p>
    );
  const tools: [typeof I.Cpu, string, () => void][] = [
    [I.FolderOpen, t(...copy.openEfi), open],
    [
      I.ClockCounterClockwise,
      t(...copy.backUpEfi),
      () => (r ? run({ kind: "backup" }) : go(12)),
    ],
    [
      I.ShieldCheck,
      t(...copy.checkConfig),
      () => (r ? run({ kind: "validate" }) : go(1)),
    ],
    [I.Scan, t(...copy.scanHardware), () => scan()],
    [I.Waveform, t(...copy.analyzeLog), openLog],
    [
      I.DownloadSimple,
      t(...copy.checkReleases),
      () => run({ kind: "updates" }),
    ],
    [
      I.ArrowsLeftRight,
      t(...copy.compareEfi),
      () => (r ? run({ kind: "compare" }) : go(1)),
    ],
    [I.ArrowCounterClockwise, t(...copy.recovery), () => go(12)],
    [
      I.FileArrowDown,
      t("Export report", "Экспорт отчёта"),
      () => run({ kind: "report" }),
    ],
    [I.Pulse, name(5), () => go(5)],
  ];
  const hardware: [typeof I.Cpu, string, string, string, number][] = [
    [
      I.Cpu,
      t(...copy.processor),
      m?.cpu || unknown,
      m?.cores
        ? t("Cores ", "Ядра ") +
          m.cores +
          t(" | Threads ", " | Потоки ") +
          m.threads
        : "",
      4,
    ],
    [
      I.GraphicsCard,
      t(...copy.graphics),
      gpu?.sppci_model || unknown,
      [gpu?.spdisplays_vram, metal ? "Metal" : ""].filter(Boolean).join(" · "),
      8,
    ],
    [I.Memory, t(...copy.memory), m?.ram ? M.size(+m.ram) : unknown, "RAM", 4],
    [
      I.Desktop,
      t(...copy.system),
      m?.os ? "macOS " + m.os : unknown,
      m?.arch || "",
      4,
    ],
  ];
  const groups: Record<number, string[]> = {
    4: ["SPPCIDataType", "SPBluetoothDataType"],
    16: ["SPNetworkDataType"],
    6: ["SPUSBDataType"],
    7: ["SPAudioDataType"],
    8: ["SPDisplaysDataType"],
  };
  const fields = fieldLabels(t);
  const status = (b?: boolean | null) =>
    b === null ? (
      t("Not applicable", "Неприменимо")
    ) : b == null ? (
      <>
        <I.MinusCircle />
        {unknown}
      </>
    ) : b ? (
      <>
        <I.CheckCircle />
        {ok}
      </>
    ) : (
      <>
        <I.WarningCircle />
        {t(...copy.review)}
      </>
    );
  const openUpdates = (
    <button onClick={() => run({ kind: "updates" })}>
      <I.DownloadSimple />
      {t(...copy.checkGithubReleases)}
    </button>
  );
  const menu: [string, () => void][] = [
    ...names.map((_, i): [string, () => void] => [name(i), () => go(i)]),
    ...d.tests
      .filter(([, result]) => result === false)
      .map(([key]): [string, () => void] => [
        t("Review", "Проверьте") +
          " · " +
          (key === "architecture" ? t("Architecture", "Архитектура") : key),
        () => go(5),
      ]),
    ...(r?.issues ?? []).map(([key, value]): [string, () => void] => [
      msg(key) + " · " + value,
      () => {
        select(0);
        go(1);
      },
    ]),
    ...tools.map(([, label, fn]): [string, () => void] => [label, fn]),
    ...[
      t(...copy.language),
      t(...copy.interval),
      t(...copy.transparency),
      t(...copy.advanced),
    ].map((x): [string, () => void] => [x, () => go(15)]),
    ...articles.map(([key]): [string, () => void] => [
      key,
      () => {
        go(14);
        filter(key);
      },
    ]),
  ];
  const results = menu.filter(([s]) =>
    s.toLowerCase().includes(term.toLowerCase()),
  );
  const cards = (
    <div className="specs">
      {hardware.map(([Icon, title, value, meta, id]) => (
        <button key={title} onClick={() => go(id)}>
          <div className="emblem">
            <Icon size={30} weight="fill" />
          </div>
          <div>
            <small>{title}</small>
            <b>{value}</b>
            <small>{meta}</small>
          </div>
        </button>
      ))}
    </div>
  );
  const togglePreference = (
    key:
      | "advanced"
      | "compact"
      | "motion"
      | "glass"
      | "history"
      | "metrics"
      | "dense"
      | "large"
      | "dim",
    label: string,
  ) => (
    <Row key={key} name={label}>
      <button
        role="switch"
        aria-label={label}
        aria-checked={p[key]}
        onClick={() => save({ [key]: !p[key] })}
      >
        <i />
      </button>
    </Row>
  );
  const languagePicker = (
    <Row name={t(...copy.language)}>
      <select
        aria-label={t(...copy.language)}
        value={p.ru ? "ru" : "en"}
        onChange={(e) => save({ ru: e.target.value === "ru" })}
      >
        <option value="ru">Русский</option>
        <option value="en">English</option>
      </select>
    </Row>
  );
  const center = (
    <OpenCore machine={m} review={r} go={go} t={t} edit={() => select(1)} />
  );
  const volumes = (
    <Volumes
      t={t}
      owned={owned}
      mount={(disk) =>
        run({
          kind: "mount",
          id: disk.id,
          parent: disk.parent,
          uuid: disk.uuid,
          mount: !disk.mounted,
        })
      }
      machine={m}
      open={() => go(9)}
      busy={!!busy}
      advanced={advanced}
      select={(d, finder) =>
        run({
          kind: "partition",
          id: d.id,
          parent: d.parent,
          uuid: d.uuid,
          finder,
        })
      }
    />
  );
  const sidebarItem = (i: number) => (
    <SidebarItem
      key={i}
      label={name(i)}
      Icon={icons[i]}
      gap={[1, 4, 12].includes(i)}
      alert={i === 5 && d.failed > 0}
      active={page === i}
      onClick={() => go(i)}
    />
  );
  let body: ReactNode;
  switch (page) {
    case 0:
      body = (
        <Dashboard
          key={volume}
          volume={volume}
          t={t}
          machine={m}
          report={d}
          interval={p.interval}
          animate={p.motion && !reduced}
          go={go}
          version={oc}
          scanning={busy === "scan"}
          openCore={() => {
            go(1);
            select(4);
          }}
        />
      );
      break;
    case 1:
      body = !r ? (
        <>
          {tab === 4 && center}
          {volumes}
          {prompt}
        </>
      ) : (
        <>
          <div className="buttons">
            {pick}
            <button onClick={() => run({ kind: "validate" })}>
              ocvalidate
            </button>
            <button onClick={() => run({ kind: "compare" })}>
              {t(...copy.compare)}
            </button>
            <button onClick={() => run({ kind: "backup" })}>
              {t(...copy.backUpEfiDetail)}
            </button>
          </div>
          {owned.length > 0 && volumes}
          {hint(t(...copy.filesAreHeldAsASnapshot))}
          <div className="tabs">
            {[
              name(5) + " · " + r.issues.length,
              "config.plist",
              "SHA-256 · " + Object.keys(r.files).length,
              t(...copy.changes),
              "OpenCore",
            ].map((s, i) => (
              <button
                key={i}
                className={tab === i ? "active" : ""}
                onClick={() => {
                  select(i);
                  filter("");
                }}
              >
                {s}
              </button>
            ))}
          </div>
          {tab === 0 && (
            <>
              <Builder
                key={r.files["OC/config.plist"]}
                work={work}
                t={t}
                run={run}
                busy={!!busy}
                review={r}
                findings={findings}
                reveal={reveal("staging")}
              />
              <Section
                title="OpenCore"
                tools={<small>{r.version || unknown}</small>}
              >
                {findings(r.issues)}
              </Section>
              <Section
                title="ocvalidate"
                tools={<small>OpenCore {r.version ?? unknown}</small>}
              >
                <p>
                  {r.version
                    ? t(
                        "Only the matching verified validator is used. A pass cannot guarantee boot.",
                        "Используется только проверенный валидатор соответствующей версии. Успешный результат не гарантирует загрузку.",
                      )
                    : msg("version")}
                </p>
                {status(result?.[0])}
                <pre>{result?.[1]}</pre>
              </Section>
            </>
          )}
          {tab === 1 && (
            <PlistEditor
              t={t}
              review={r}
              draft={draft}
              edits={edits}
              redo={redo}
              preview={(next, history) =>
                run({ kind: "preview", edits: next }, history)
              }
              stage={() =>
                draft && run({ kind: "stage", edits, digest: draft.digest })
              }
              busy={!!busy}
              reveal={reveal("staging")}
              results={
                stage && (
                  <div className="confirmation">
                    <p>staging | {stage.id}</p>
                    {stage.backup && <Row name={name(12)}>{stage.backup}</Row>}
                    {stage.digest && (
                      <Row name="SHA-256">
                        <code>{stage.digest}</code>
                      </Row>
                    )}
                    <Row name="ocvalidate">
                      {stage.unavailable
                        ? msg(stage.unavailable)
                        : status(stage.validation?.[0])}
                    </Row>
                    {findings(stage.issues)}
                    <pre>{stage.validation?.[1]}</pre>
                  </div>
                )
              }
            />
          )}
          {tab === 4 && center}
          {(tab === 2 || tab === 3) && (
            <Section
              title={tab === 2 ? "SHA-256" : "+ | − | ~"}
              tools={searchBox}
            >
              {tab === 2 ? (
                <FileTree files={r.files} term={q} />
              ) : !diff ? (
                <p>{t(...copy.chooseCompareToOpenTheSecond)}</p>
              ) : (
                Object.entries(diff)
                  .filter(([k]) => matches(k))
                  .slice(0, 250)
                  .map(([k, v]) => (
                    <Row key={k} name={k}>
                      <code>{v}</code>
                    </Row>
                  ))
              )}
              {tab === 3 && diff && !Object.keys(diff).length && (
                <p>{t(...copy.identicalFiles)}</p>
              )}
            </Section>
          )}
        </>
      );
      break;
    case 2:
      body = (
        <>
          {logs.length > 0 && (
            <div className="buttons">
              <button className="primary" onClick={openLog}>
                <I.FileText />
                {logs.length
                  ? t(...copy.compareAnotherLog)
                  : t(...copy.openLog)}
              </button>
              <button
                disabled={!!busy}
                onClick={() => run({ kind: "clearLog" })}
              >
                {t("Clear logs", "Очистить журналы")}
              </button>
            </div>
          )}
          {logs.length > 0 && hint(t(...copy.openAnOpencoreLogPanicReport))}
          {logs.length === 0 && (
            <div className="empty panel">
              <I.TerminalWindow size={46} weight="fill" />
              <h2>{t("Boot timeline", "События загрузки")}</h2>
              <p>{t(...copy.openAnOpencoreLogPanicReport)}</p>
              <p>
                {t(
                  "Open two logs to locate the first difference.",
                  "Откройте два журнала для поиска первого расхождения.",
                )}
              </p>
              <button className="primary" onClick={openLog}>
                <I.FileText />
                {t(...copy.openLog)}
              </button>
            </div>
          )}
          {!logs.length && <Guide t={t} />}
          <Logs key={logs[0]?.id} logs={logs} t={t} />
        </>
      );
      break;
    case 3:
      body = !r ? (
        prompt
      ) : (
        <>
          <div className="buttons">
            {pick}
            {openUpdates}
          </div>
          {r.kexts.length > 0 && (
            <KextUpdate
              plan={plan}
              t={t}
              busy={!!busy}
              request={(digest) => run({ kind: "kextUpdate", digest })}
              findings={findings}
              reveal={reveal("staging")}
            />
          )}
          <Section title="OC/Kexts" tools={searchBox}>
            {!r.kexts.length && <p>{empty}</p>}
            <KextTable
              items={r.kexts.filter((k) => matches(k.name + k.id))}
              os={m?.os}
              versions={versions}
              t={t}
            />
          </Section>
          {findings(
            r.issues.filter(
              ([k, v]) => k === "dependency" || v.includes(".kext"),
            ),
          )}
        </>
      );
      break;
    case 4:
    case 6:
    case 7:
    case 8:
    case 16:
      body = (
        <>
          {page === 4 && (
            <>
              {cards}
              <Section title={t("System checks", "Проверки системы")}>
                <Row
                  name={t(
                    "Reported CPU frequency",
                    "Частота CPU по данным системы",
                  )}
                >
                  {m?.frequency
                    ? new Intl.NumberFormat(p.ru ? "ru" : "en", {
                        maximumFractionDigits: 2,
                      }).format(m.frequency / 1e9) + t(" GHz", " ГГц")
                    : "N/A · hw.cpufrequency"}
                </Row>
                <Row name={m?.arch || unknown}>{status(d.tests[0][1])}</Row>
                <Row name="macOS">{status(d.tests[1][1])}</Row>
              </Section>
              <Monitor
                key={root}
                ram={Number(m?.ram)}
                t={t}
                interval={p.interval}
              />
            </>
          )}
          {page === 6 && (
            <>
              <Mapper
                t={t}
                run={run}
                busy={!!busy}
                work={work}
                reveal={reveal("reports")}
              />
              <div className="port-list">
                {m?.groups.SPUSBDataType?.map((dev, i) => (
                  <div className="panel" key={i}>
                    <I.Usb weight="fill" size={20} />
                    <span>
                      {dev._name || "USB"}
                      <small>
                        {dev.location_id || dev.host_controller || ""}
                      </small>
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
          {page === 8 && (
            <div className="feature-row panel">
              <I.Monitor weight="fill" size={46} />
              <div>
                <h2>{gpu?.sppci_model || unknown}</h2>
                <p>
                  {gpu?.spdisplays_vram} ·{" "}
                  {metal?.replace(/^spdisplays_metal([0-9]+)$/, "Metal $1") ||
                    unknown}
                </p>
              </div>
            </div>
          )}
          {page === 8 && <GPUReadings t={t} interval={p.interval} />}
          {page === 7 && (
            <div className="feature-row panel">
              <I.SpeakerHigh weight="fill" size={42} />
              <div>
                <h2>{t("Audio devices", "Аудиоустройства")}</h2>
                <p>
                  system_profiler ·{" "}
                  {m?.groups.SPAudioDataType?.length ?? unknown}
                </p>
              </div>
            </div>
          )}
          {(page === 7 || page === 8) && (
            <Section title="boot-args · NVRAM">
              <Row name={page === 7 ? "alcid" : "GPU"}>
                {m?.nvram?.["boot-args"]
                  ?.split(" ")
                  .filter((x) =>
                    page === 7
                      ? x.startsWith("alcid")
                      : x.includes("weg") || x.includes("rad"),
                  )
                  .join(" ") || "-"}
              </Row>
              {r?.entries
                .filter(([path]) =>
                  /layout-id|boot-args|framebuffer/.test(path.join("/")),
                )
                .map(([path, , v]) => (
                  <Row key={path.join("/")} name={path.join("/")}>
                    {v}
                  </Row>
                ))}
            </Section>
          )}
          {groups[page].map((key) => (
            <Section
              key={key}
              title={advanced ? key : (fields[key] ?? key)}
              tools={<small>system_profiler</small>}
            >
              {m?.groups[key]?.length ? (
                m.groups[key].map((dev, i) => (
                  <details open={advanced || i === 0} key={i}>
                    <summary>{dev.sppci_model || dev._name || key}</summary>
                    {Object.entries(dev)
                      .filter(([k]) => k !== "_name")
                      .map(([k, v]) => (
                        <Row name={advanced ? k : (fields[k] ?? k)} key={k}>
                          {advanced
                            ? v
                            : v
                                .replace(
                                  /^spdisplays_metal([0-9]+)$/,
                                  "Metal $1",
                                )
                                .replace(/^spdisplays_gpu$/, "GPU")
                                .replace(
                                  /^affirmative_string$/,
                                  t("Yes", "Да"),
                                )}
                        </Row>
                      ))}
                  </details>
                ))
              ) : (
                <p>{unknown}</p>
              )}
            </Section>
          ))}
        </>
      );
      break;
    case 5:
      body = (
        <>
          <div className="buttons">
            <button onClick={() => run({ kind: "report" })}>
              {t("Export report", "Экспорт отчёта")}
            </button>
            <button onClick={() => scan(false)}>{t(...copy.quickScan)}</button>
            <button onClick={() => run({ kind: "history" })}>
              {t(...copy.history)}
            </button>
          </div>
          <Section
            title={t(...copy.checks) + " · " + d.known + " | " + d.applicable}
          >
            <Row name={t(...copy.systemHealth)}>
              {d.score == null || busy === "scan"
                ? t("Diagnostics incomplete", "Диагностика не завершена")
                : d.score + " " + t(...copy.outOf100)}
            </Row>
            <Row name={t("Passed", "Успешно")}>{d.passed}</Row>
            <Row name={t(...copy.failedChecks)}>{d.failed}</Row>
            <Row name={t("Unknown", "Нет данных")}>{d.pending}</Row>
            <p>{t(...copy.scoreRule)}</p>
            <Checks tests={d.tests} t={t} status={status} go={go} />
          </Section>
          <Evidence machine={m} review={r} logs={logs} t={t} go={go} />
          {!r && (
            <Section title="EFI">
              <p>{t(...copy.theSourceStaysReadOnlyChoose)}</p>
              {pick}
            </Section>
          )}
          {r && findings(r.issues)}
          {past.length > 0 && (
            <Section title={t(...copy.history)}>
              <Events t={t} past={past} />
            </Section>
          )}
        </>
      );
      break;
    case 9:
      body = (
        <>
          <Section title={t("Overview volume", "Том в обзоре")}>
            <Row name={t("Monitor space on", "Контроль места")}>
              <select
                aria-label={t("Monitored volume", "Выбранный том")}
                disabled={!!busy}
                value={volume}
                onChange={(e) => monitorVolume(e.target.value)}
              >
                <option value="">{t("System Data", "Данные системы")}</option>
                {m?.volumes.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
              <button onClick={() => go(0)}>
                {name(0)}
                <I.CaretRight />
              </button>
            </Row>
            <p>
              {t(
                "Mounted local volumes only. Rescanning resets the selection to system Data.",
                "Доступны подключённые локальные тома. После повторного сканирования выбирается системный том Data.",
              )}
            </p>
          </Section>
          {hint(t(...copy.theActiveBootPartitionIsUnknown))}
          {m?.disks
            ?.filter((d) => !d.parent)
            .map((d) => {
              const children = m.disks!.filter((x) => x.parent === d.id);
              return (
                <Section
                  key={d.id}
                  title={[d.model, d.id, M.size(d.bytes)]
                    .filter(Boolean)
                    .join(" · ")}
                  tools={
                    <small>
                      {d.format} · {d.smart || "diskutil"}
                    </small>
                  }
                >
                  <div className="bar">
                    {children.map((c) => (
                      <i
                        key={c.id}
                        style={{ flex: c.bytes }}
                        title={c.id + " " + M.size(c.bytes)}
                      />
                    ))}
                  </div>
                  {children.map((c) => (
                    <Row
                      key={c.id}
                      name={
                        <div>
                          {c.id} · {c.format || c.fs}
                          {advanced && <small>{c.uuid}</small>}
                          {c.fs && c.format && <small>{c.fs}</small>}
                          {advanced && c.mount && <small>{c.mount}</small>}
                        </div>
                      }
                    >
                      {c.mounted && <I.HardDrive />}
                      {c.mounted && c.free != null && (
                        <small>
                          {t(...copy.free)} · {M.size(c.free)}
                        </small>
                      )}
                      {M.size(c.bytes)}
                    </Row>
                  ))}
                </Section>
              );
            }) ?? unknown}
        </>
      );
      break;
    case 10:
      body = (
        <>
          <Tables work={work} t={t} run={run} busy={!!busy} review={r} />
          {r ? pick : prompt}
        </>
      );
      break;
    case 11:
      body = (
        <Section title="NVRAM" tools={searchBox}>
          <p>{t(...copy.onlySelectedBootFlagsAreShown)}</p>
          {Object.entries(m?.nvram ?? {})
            .filter(([k]) => matches(k))
            .map(([k, v]) => (
              <Row name={k} key={k}>
                {v || "•••"}
              </Row>
            ))}
        </Section>
      );
      break;
    case 12:
      body = (
        <Backups
          t={t}
          ids={backups}
          run={run}
          busy={!!busy}
          imported={!!r}
          open={pick}
          manifest={manifest}
          comparison={comparison}
          reveal={
            <div className="buttons">
              {reveal("backups")}
              {reveal("staging")}
              {reveal("reports")}
            </div>
          }
        />
      );
      break;
    case 13:
      body = (
        <>
          <Section title={t(...copy.diagnosticReport)}>
            <p>{t(...copy.txtScanCountsEfiFileAnd)}</p>
            <div className="buttons">
              <button onClick={() => run({ kind: "report" })}>
                {t(...copy.saveReport)}
              </button>
              {reveal("reports")}
            </div>
          </Section>
          <Section title={name(5)}>
            <div className="buttons">
              <button onClick={() => go(5)}>{t(...copy.viewChecks)}</button>
              <button onClick={openLog}>{t(...copy.analyzeLog)}</button>
              <button onClick={() => go(18)}>{name(18)}</button>
            </div>
          </Section>
        </>
      );
      break;
    case 17:
      body = (
        <>
          <Section
            title={t("Power settings", "Параметры питания")}
            tools={<small>pmset</small>}
          >
            {!Object.keys(m?.power ?? {}).length && <p>{unknown}</p>}
            {Object.entries(m?.power ?? {}).map(([key, v]) => (
              <Row key={key} name={advanced ? key : (fields[key] ?? key)}>
                {["sleep", "displaysleep", "disksleep"].includes(key)
                  ? v
                    ? v + t(" min", " мин")
                    : t("Off", "Выкл.")
                  : key === "hibernatemode" || advanced
                    ? v
                    : v
                      ? t("Yes", "Да")
                      : t("No", "Нет")}
              </Row>
            ))}
          </Section>
          <Section
            title={t("Sleep and wake events", "События сна и пробуждения")}
          >
            <p>
              {t(
                "Open a log to inspect sleep and wake events. Their order alone cannot establish the cause.",
                "Откройте журнал для просмотра событий сна и пробуждения. Их порядок сам по себе не устанавливает причину.",
              )}
            </p>
            <button onClick={openLog}>{t(...copy.openLog)}</button>
            {logs[0]?.sleep.map(([id, line]) => (
              <Row key={id} name={id}>
                <code>{line}</code>
              </Row>
            ))}
          </Section>
        </>
      );
      break;
    case 18:
      body = (
        <>
          <Section
            title={t(...copy.updateChecklist)}
            tools={
              <select value={target} onChange={(e) => aim(+e.target.value)}>
                {[12, 13, 14, 15].map((n) => (
                  <option value={n} key={n}>
                    macOS {n}
                  </option>
                ))}
              </select>
            }
          >
            <Row name={t("Architecture", "Архитектура")}>
              {m?.arch || unknown}
            </Row>
            <Row name="GPU">{gpu?.sppci_model || unknown}</Row>
            <Row name="OpenCore">{oc}</Row>
            <Row name={name(12)}>{backups.length}</Row>
            <p>
              {t(...copy.compatibilityUnconfirmedCheckReleaseNotesFor)} macOS{" "}
              {target}.
            </p>
            {openUpdates}
            {versions &&
              Object.entries(versions).map(([key, v]) => (
                <Row name={key} key={key}>
                  {r?.kexts.find((k) => k.name === key + ".kext")?.version ||
                    "-"}{" "}
                  → {v || unknown}
                </Row>
              ))}
          </Section>
        </>
      );
      break;
    case 14:
      body = (
        <Section title={t(...copy.offlineGuide)} tools={searchBox}>
          <button onClick={() => introduce(true)}>
            <I.BookOpen />
            {t("Getting started", "Знакомство с evytools")}
          </button>
          {articles
            .filter((a) => matches(a.join(" ")))
            .map(([key, en, ru, url]) => (
              <article key={key}>
                <b>{key}</b>
                <p>{t(en, ru)}</p>
                <code>{url}</code>
              </article>
            ))}
          <small>2026-12-17</small>
        </Section>
      );
      break;
    case 15:
      body = (
        <>
          <Section title={t(...copy.preferences)}>
            {languagePicker}
            {togglePreference("advanced", t(...copy.advancedMode))}
          </Section>
          <Section title={t("Appearance", "Оформление")}>
            {togglePreference("compact", t(...copy.compactSidebar))}
            {togglePreference("glass", t(...copy.transparency))}
            {p.glass &&
              togglePreference("dim", t("Darker glass", "Затемнение стекла"))}
            {togglePreference("large", t("Larger text", "Увеличенный текст"))}
            {togglePreference("dense", t("Compact rows", "Компактные строки"))}
            {togglePreference("motion", t(...copy.motion))}
          </Section>
          <Section title={name(5)}>
            {togglePreference("history", t(...copy.saveScanCounts))}
            {togglePreference(
              "metrics",
              t(
                "Keep CPU, GPU and RAM readings for 7 days",
                "Хранить показатели CPU, GPU и RAM 7 дней",
              ),
            )}
            <Row name={t(...copy.monitorInterval)}>
              <select
                value={p.interval}
                onChange={(e) =>
                  save({ interval: +e.target.value as M.Prefs["interval"] })
                }
              >
                {[2, 5, 10, 30].map((v) => (
                  <option value={v} key={v}>
                    {v} {t("s", "с")}
                  </option>
                ))}
              </select>
            </Row>
          </Section>
          <Section title={t(...copy.storage)}>
            <Row name={<span className="storage-path">{root}</span>}>
              <button onClick={() => run({ kind: "storage" })}>
                {t(...copy.switchFolder)}
              </button>
            </Row>
            <Row name="SQLite">
              <button onClick={() => run({ kind: "database" })}>
                {t(...copy.backUpDatabase)}
              </button>
            </Row>
          </Section>
          <Section title={name(18)}>
            <Row name="evytools">2.0.0-alpha.4</Row>
            <button onClick={() => go(18)}>
              {t(...copy.updateChecklist)}
              <I.CaretRight />
            </button>
          </Section>
        </>
      );
      break;
  }
  return (
    <div
      className={
        "app " +
        (p.compact ? "compact " : "") +
        (p.glass ? "" : "solid ") +
        (p.large ? "large " : "") +
        (p.dense ? "dense " : "") +
        (p.dim ? "dim " : "") +
        (p.motion && !reduced ? "" : "still")
      }
    >
      <svg
        width="0"
        height="0"
        aria-hidden="true"
        style={{ position: "absolute" }}
      >
        <defs>
          <linearGradient id="silver" x1="0" y1="0" x2="0.3" y2="1">
            <stop stopColor="white" />
            <stop offset=".54" stopColor="#f5f5f5" />
            <stop offset="1" stopColor="#c2c2c2" />
          </linearGradient>
        </defs>
      </svg>
      {p.glass && <Field />}
      <aside>
        <div data-tauri-drag-region className="drag">
          <button
            aria-label={t(...copy.sidebar)}
            onClick={() => save({ compact: !p.compact })}
          >
            <I.SidebarSimple size={19} />
          </button>
        </div>
        <button
          className="search"
          title={t(...copy.search)}
          aria-label={t(...copy.search)}
          onClick={() => {
            search(true);
            find("");
          }}
        >
          <I.MagnifyingGlass />
          <span>{t(...copy.search)}</span>
          <kbd>⌘ K</kbd>
        </button>
        <nav
          onKeyDown={(e) => {
            const buttons = Array.from(
              e.currentTarget.querySelectorAll<HTMLElement>("button,summary"),
            ).filter((item) => item.getClientRects().length);
            const i = buttons.indexOf(e.target as HTMLButtonElement);
            if (i >= 0 && ["ArrowUp", "ArrowDown"].includes(e.key)) {
              e.preventDefault();
              buttons[
                (i + buttons.length + (e.key === "ArrowDown" ? 1 : -1)) %
                  buttons.length
              ].focus();
            }
          }}
          aria-label={t("Sections", "Разделы")}
        >
          <div className="nav-scroll">
            {[0, 5, 1, 2, 3, 10, 11, 4].map(sidebarItem)}
            <details
              className="more"
              open={expanded}
              onToggle={(e) => expand(e.currentTarget.open)}
            >
              <summary title={t("More", "Ещё")}>
                <I.Stack />
                <span>{t("More", "Ещё")}</span>
                <I.CaretDown />
              </summary>
              {[8, 7, 16, 6, 9, 17, 12, 18, 13].map(sidebarItem)}
            </details>
          </div>
          <SidebarItem
            Icon={icons[14]}
            label={name(14)}
            gap={false}
            active={page === 14}
            onClick={() => go(14)}
          />
          <SidebarItem
            Icon={icons[15]}
            label={name(15)}
            gap={false}
            active={page === 15}
            onClick={() => go(15)}
          />
        </nav>
      </aside>
      <main>
        <header data-tauri-drag-region>
          <h1 data-tauri-drag-region>{name(page)}</h1>
          {root && page === 0 && (
            <div className="home-tools">
              <button
                aria-label={t("Safety", "Защита данных")}
                title={t(...copy.readOnlySource)}
                onClick={() => safety(true)}
              >
                <I.LockSimple />
              </button>
              <button disabled={!!busy} onClick={open}>
                <I.FolderOpen />
                {t(...copy.openEfi)}
              </button>
            </div>
          )}
          {root && <ScanMenu t={t} scan={scan} busy={!!busy} />}
        </header>
        {notice && root && (
          <div role="alert" className={bad ? "notice error" : "notice"}>
            {bad ? <I.WarningCircle /> : <I.CheckCircle />}
            {bad ? msg(notice) : notice}
            <button aria-label={t("Close", "Закрыть")} onClick={() => tell("")}>
              <I.X />
            </button>
          </div>
        )}
        {busy && (
          <div role="status" className="notice progress">
            <I.Pulse />
            {busy === "scan" ? t(...copy.readingHardware) : t(...copy.working)}
            {[
              "scan",
              "updates",
              "folder",
              "zip",
              "backup",
              "restore",
              "exportBackup",
              "snapshot",
              "compareBackups",
              "partition",
              "stage",
              "kextUpdate",
              "compare",
            ].includes(busy) && (
              <button onClick={() => invoke("cancel")}>
                {t(...copy.cancel)}
              </button>
            )}
          </div>
        )}
        <div key={page} className={"content page-" + page}>
          {root
            ? body
            : !busy && (
                <div className="empty">
                  <I.HardDrives size={42} />
                  <p>{msg("storage")}</p>
                  <div className="buttons">
                    <button onClick={() => run({ kind: "start" })}>
                      {t(...copy.retry)}
                    </button>
                    <button onClick={() => run({ kind: "storage" })}>
                      {t(...copy.chooseFolder)}
                    </button>
                  </div>
                </div>
              )}
        </div>
      </main>
      {welcome && root && (
        <div className="shade">
          <div
            className="safety"
            role="dialog"
            aria-modal="true"
            aria-label="evytools"
          >
            <h2>{t("Local storage", "Локальное хранилище")}</h2>
            <p>
              {t(
                "Inspect hardware, boot logs and OpenCore. The original EFI stays read-only.",
                "Проверяйте оборудование, журналы загрузки и OpenCore. Исходная EFI доступна только для чтения.",
              )}
            </p>
            {languagePicker}
            <Row name={t(...copy.storage)}>
              <code>{root}</code>
            </Row>
            <button
              autoFocus
              disabled={!!busy}
              onClick={() => {
                introduce(false);
                go(0);
                scan();
              }}
            >
              <I.Scan />
              {t(...copy.scanHardware)}
            </button>
            <button onClick={() => introduce(false)}>
              {t("Skip", "Пропустить")}
            </button>
          </div>
        </div>
      )}
      {safe && (
        <div className="shade" onClick={() => safety(false)}>
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="safety"
          >
            <I.ShieldCheck size={36} weight="fill" />
            <h2>{t(...copy.readOnlySource)}</h2>
            <p>{t(...copy.restoreVerifiesTheManifestAndWrites)}</p>
            <p>
              {t(
                "Reports omit raw logs and paths. Review backups before sharing.",
                "В отчёте нет исходных логов и путей. Проверьте копии перед отправкой.",
              )}
            </p>
            <button
              autoFocus
              onClick={() => {
                safety(false);
                go(12);
              }}
            >
              {name(12)}
              <I.CaretRight />
            </button>
            <button onClick={() => safety(false)}>
              {t("Close", "Закрыть")}
            </button>
          </div>
        </div>
      )}
      {palette && (
        <div className="shade" onClick={() => search(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t(...copy.search)}
            onClick={(e) => e.stopPropagation()}
          >
            <input
              autoFocus
              value={term}
              placeholder={t(...copy.findToolsSettingsAndHelp)}
              onChange={(e) => find(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && results[0]) {
                  search(false);
                  results[0][1]();
                }
              }}
            />
            {results.map(([s, fn], i) => (
              <button
                key={i}
                onClick={() => {
                  search(false);
                  fn();
                }}
              >
                {s}
                <I.CaretRight />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
