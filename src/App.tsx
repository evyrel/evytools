import {
  Checks,
  Events,
  FileTree,
  KextTable,
  SidebarItem,
  ScanMenu,
  ToolButton,
  Volumes,
} from "./panels";
import { copy } from "./locales";
import { useEffect, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";
import { motion, MotionConfig, useReducedMotion } from "motion/react";
import * as I from "./icons";
import * as M from "./model";
import { articles, messages, names } from "./locales";
import { Section, Row, Gauge, Monitor, Logs, type T } from "./widgets";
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
];
const defaults: M.Prefs = {
  ru: navigator.language.startsWith("ru"),
  glass: true,
  compact: false,
  advanced: false,
  motion: true,
  interval: 5,
  history: true,
};
const strings = z.array(z.string());
const updates = z.record(z.string(), z.string().nullable());
const history = z.array(z.tuple([z.number(), z.string(), z.string()]));
type Action =
  | {
      kind:
        | "start"
        | "storage"
        | "folder"
        | "zip"
        | "backup"
        | "compare"
        | "validate"
        | "backups"
        | "report"
        | "log"
        | "updates"
        | "database"
        | "history";
    }
  | { kind: "scan"; full: boolean }
  | { kind: "settings"; prefs: M.Prefs }
  | { kind: "verify" | "restore"; id: string }
  | { kind: "reveal"; area: "backups" | "reports" | "staging" }
  | { kind: "stage"; edits: M.Edit[] };
export function App() {
  const [p, set] = useState(defaults),
    [page, nav] = useState(0),
    [busy, working] = useState(""),
    [notice, tell] = useState(""),
    [bad, error] = useState(false),
    [root, store] = useState("");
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
  const reduced = useReducedMotion();
  const [safe, safety] = useState(false);
  const [recent, remember] = useState<z.infer<typeof history>>([]);
  const t: T = (en, ru) => (p.ru ? ru : en);
  const name = (i: number) => t(...(names[i] as readonly [string, string]));
  const msg = (key: string) => t(...(messages[key] ?? messages.failed));
  const unknown = t(...copy.notChecked),
    empty = t(...copy.noEntries),
    ok = t(...copy.verified),
    advanced = p.advanced;
  const go = (n: number) => {
    nav(n);
    filter("");
    search(false);
    find("");
  };
  async function run(action: Action) {
    const kind = action.kind;
    working(kind);
    tell("");
    error(false);
    try {
      const data = await invoke("run", { action });
      if (
        ["scan", "folder", "zip", "restore", "stage", "backup"].includes(kind)
      ) {
        void invoke("run", { action: { kind: "history" } })
          .then((entries) => {
            const parsed = history.safeParse(entries);
            if (parsed.success) remember(parsed.data.slice(0, 3));
          })
          .catch(() => remember([]));
      }
      switch (kind) {
        case "start":
        case "storage": {
          const v = M.start.parse(data);
          set(v.prefs ?? defaults);
          store(v.path);
          list(v.backups);
          system(undefined);
          review(undefined);
          show([]);
          remember([]);
          log([]);
          change([]);
          validate(undefined);
          staged(undefined);
          compare(undefined);
          go(0);
          await run({ kind: "scan", full: true });
          break;
        }
        case "scan":
          system(M.machine.parse(data));
          break;
        case "folder":
        case "zip":
          review(M.review.parse(data));
          compare(undefined);
          validate(undefined);
          staged(undefined);
          change([]);
          revert([]);
          select(0);
          go(1);
          break;
        case "backups":
          list(strings.parse(data));
          break;
        case "backup":
          list((old) => [String(data), ...old]);
          tell(t(...copy.verifiedBackupSaved) + " · " + data);
          break;
        case "restore":
          tell(t(...copy.restoredToStaging) + " / " + data);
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
          tell(t(...copy.savedToReports) + " / " + data);
          break;
        case "log": {
          const v = M.trace.parse(data);
          log((old) => [v, ...old].slice(0, 2));
          go(2);
          break;
        }
        case "updates":
          versionsSet(updates.parse(data));
          if (page !== 3) go(13);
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
          await run({ kind: "backups" });
          break;
      }
    } catch (e) {
      if (e !== "cancel") {
        const key = String(e);
        if (key === "storage" || key === "offline") store("");
        tell(key);
        error(true);
      }
    } finally {
      working("");
    }
  }
  useEffect(() => {
    void run({ kind: "start" });
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        search(true);
        find("");
      }
      if (e.key === "Escape") {
        search(false);
        safety(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    document.documentElement.lang = p.ru ? "ru" : "en";
  }, [p.ru]);
  const save = (o: Partial<M.Prefs>) =>
    void run({ kind: "settings", prefs: { ...p, ...o } });
  const scan = (full = true) => void run({ kind: "scan", full });
  const open = () => void run({ kind: "folder" });
  const openLog = () => void run({ kind: "log" });
  const reveal = (area: "backups" | "reports" | "staging") => (
    <button onClick={() => run({ kind: "reveal", area })}>
      <I.ArrowSquareOut />
      Finder · {area}
    </button>
  );
  const d = M.diagnose(m, r),
    esp = m?.disks?.filter((x) => x.format === "EFI");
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
              "inspect versions, load order and dependencies in OC/Kexts.",
              "проверьте версии, порядок загрузки и зависимости в OC/Kexts.",
            )
          : page === 10
            ? t(
                "inspect table signatures, lengths and checksums in OC/ACPI.",
                "проверьте сигнатуры, размеры и контрольные суммы таблиц в OC/ACPI.",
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
      t("export report", "экспорт отчёта"),
      () => run({ kind: "report" }),
    ],
    [I.Shield, t("safety", "защита данных"), () => safety(true)],
  ];
  const hardware: [typeof I.Cpu, string, string, string, number][] = [
    [
      I.Cpu,
      t(...copy.processor),
      m?.cpu.replace(/\(R\)|\(TM\)| CPU/g, "").split("@")[0] || unknown,
      m?.cores ? m.cores + " / " + m.threads + " · " + m.arch : "",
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
    4: ["SPPCIDataType", "SPNetworkDataType", "SPBluetoothDataType"],
    6: ["SPUSBDataType"],
    7: ["SPAudioDataType"],
    8: ["SPDisplaysDataType"],
  };
  const label = (v: string) =>
    v
      .replace(/^(_|spdisplays_|sppci_|coreaudio_device_)/, "")
      .replaceAll("_", " ");
  const status = (b?: boolean | null) =>
    b == null ? (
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
  const latest = edits.filter(
    (e, i) =>
      !edits
        .slice(i + 1)
        .some((v) => JSON.stringify(v.path) === JSON.stringify(e.path)),
  );
  const menu: [string, () => void][] = [
    ...names.map((_, i): [string, () => void] => [name(i), () => go(i)]),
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
            <Icon size={25} weight="fill" />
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
  let body: ReactNode;
  switch (page) {
    case 0:
      body = (
        <>
          <div className="overview">
            <div className="overview-main">
              <div className="hero panel">
                <Gauge score={d.score} t={t} onClick={() => go(5)} />
                <div className="summary">
                  <h2>{t(...copy.systemHealth)}</h2>
                  <p>
                    {t(...copy.checksComplete)} · {d.known} / {d.tests.length}
                  </p>
                  <div className="ticks">
                    {d.tests.map(([key, b]) => (
                      <i
                        key={key}
                        title={key}
                        className={b == null ? "" : b ? "on" : "issue"}
                      />
                    ))}
                  </div>
                  <button className="link" onClick={() => go(5)}>
                    {t(...copy.failedChecks)} · {d.failed}
                    <I.CaretRight />
                  </button>
                </div>
              </div>
              <div className="heading">
                <h2>{name(4)}</h2>
                <button className="link" onClick={() => go(4)}>
                  {t(...copy.details)}
                  <I.CaretRight />
                </button>
              </div>
              {cards}
              <div className="heading">
                <h2>{t(...copy.quickActions)}</h2>
              </div>
              <div className="actions">
                {tools.map((tool) => (
                  <ToolButton key={tool[1]} tool={tool} disabled={!!busy} />
                ))}
              </div>
            </div>
            <div className="rail">
              <Section
                title={t("boot environment", "загрузочная среда")}
                tools={
                  <button
                    className="icon-btn"
                    aria-label={name(1)}
                    onClick={() => go(1)}
                  >
                    <I.ArrowUpRight />
                  </button>
                }
              >
                <div className="quick">
                  <Row name="EFI">
                    {r
                      ? t(...copy.opened)
                      : esp
                        ? t(...copy.partitions) + " · " + esp.length
                        : unknown}
                  </Row>
                  <Row name="OpenCore">{oc}</Row>
                  <Row name={name(12)}>{backups.length}</Row>
                  <Row name="Metal">
                    {metal
                      ?.replace(/^spdisplays_metal([0-9]+)$/, "Metal $1")
                      .replace("spdisplays_mtlgpufamilysupport_", "") ||
                      unknown}
                  </Row>
                </div>
              </Section>
              <Monitor t={t} interval={p.interval} compact />
              <Section
                title={t("recent events", "события")}
                tools={
                  <button
                    className="icon-btn"
                    aria-label={t(...copy.history)}
                    onClick={() => {
                      go(5);
                      void run({ kind: "history" });
                    }}
                  >
                    <I.ClockCounterClockwise />
                  </button>
                }
              >
                <Events t={t} past={recent} />
              </Section>
            </div>
          </div>
          <div className="footer">
            <I.LockSimple />
            {t(...copy.readOnlySource)}
            <span>
              {t(...copy.lastScan)} ·{" "}
              {m ? new Date(m.stamp * 1000).toLocaleString() : unknown}
            </span>
          </div>
        </>
      );
      break;
    case 1:
      body = !r ? (
        <>
          <Volumes t={t} machine={m} open={() => go(9)} />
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
            <button onClick={() => run({ kind: "backup" })}>{name(12)}</button>
          </div>
          {hint(t(...copy.filesAreHeldAsASnapshot))}
          <div className="tabs">
            {[
              name(5) + " · " + r.issues.length,
              "config.plist",
              "SHA-256 · " + Object.keys(r.files).length,
              t(...copy.changes),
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
              <Section
                title="OpenCore"
                tools={<small>{r.version || unknown}</small>}
              >
                {findings(r.issues)}
              </Section>
              <Section title="ocvalidate">
                {status(result?.[0])}
                <pre>{result?.[1]}</pre>
              </Section>
            </>
          )}
          {tab === 1 && (
            <>
              <Section title={t(...copy.workingCopy)} tools={searchBox}>
                <div className="buttons">
                  <button
                    disabled={!edits.length}
                    onClick={() => {
                      revert([...redo, edits.at(-1)!]);
                      change(edits.slice(0, -1));
                    }}
                  >
                    {t(...copy.undo)}
                  </button>
                  <button
                    disabled={!redo.length}
                    onClick={() => {
                      change([...edits, redo.at(-1)!]);
                      revert(redo.slice(0, -1));
                    }}
                  >
                    {t(...copy.redo)}
                  </button>
                  <button
                    disabled={!edits.length}
                    onClick={() => run({ kind: "stage", edits: latest })}
                  >
                    {t(...copy.backUpAndStage)} · {latest.length}
                  </button>
                  {reveal("staging")}
                </div>
                {latest.map((x, i) => (
                  <Row key={i} name={x.path.join("/")}>
                    {
                      r.entries.find(
                        (e) => e[0].join("/") === x.path.join("/"),
                      )?.[2]
                    }{" "}
                    → {x.value}
                  </Row>
                ))}
                {stage && (
                  <>
                    <p>
                      staging / {stage.id} · ocvalidate{" "}
                      {status(stage.validation?.[0])}
                    </p>
                    {findings(stage.issues)}
                    <pre>{stage.validation?.[1]}</pre>
                  </>
                )}
                <p>{t(...copy.first200MatchesPrivateKeysAre)}</p>
                {r.entries
                  .filter(([path]) => matches(path.join("/")))
                  .slice(0, 200)
                  .map(([path, type, value]) => {
                    const id = JSON.stringify(path),
                      v =
                        latest.find((x) => JSON.stringify(x.path) === id)
                          ?.value ?? value;
                    return (
                      <Row
                        key={id}
                        name={
                          <code>
                            {path.join(" / ")} · {type}
                          </code>
                        }
                      >
                        {["integer", "bool", "string"].includes(type) ? (
                          <input
                            key={id + v}
                            defaultValue={v}
                            onBlur={(e) => {
                              if (e.target.value !== v) {
                                change([
                                  ...edits,
                                  { path, value: e.target.value },
                                ]);
                                revert([]);
                                staged(undefined);
                              }
                            }}
                          />
                        ) : (
                          value
                        )}
                      </Row>
                    );
                  })}
              </Section>
            </>
          )}
          {tab > 1 && (
            <Section
              title={tab === 2 ? "SHA-256" : "+ / − / ~"}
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
          <div className="buttons">
            <button className="primary" onClick={openLog}>
              <I.FileText />
              {logs.length ? t(...copy.compareAnotherLog) : t(...copy.openLog)}
            </button>
          </div>
          {hint(t(...copy.openAnOpencoreLogPanicReport))}
          {logs.length === 0 && (
            <div className="empty panel">
              <I.TerminalWindow size={50} weight="fill" />
              <h2>{t("boot timeline", "события загрузки")}</h2>
              <p>
                {t(
                  "open two logs to locate the first difference.",
                  "откройте два журнала для поиска первого расхождения.",
                )}
              </p>
            </div>
          )}
          <Logs key={logs[0]?.lines[0]?.[2]} logs={logs} t={t} />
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
          <Section title="OC / Kexts" tools={searchBox}>
            {!r.kexts.length && <p>{empty}</p>}
            <KextTable
              items={r.kexts.filter((k) => matches(k.name + k.id))}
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
      body = (
        <>
          {page === 4 && (
            <>
              {cards}
              <Section title={t("system checks", "проверки системы")}>
                <Row name={m?.arch || unknown}>{status(d.tests[0][1])}</Row>
                <Row name="macOS">{status(d.tests[1][1])}</Row>
              </Section>
              <Monitor t={t} interval={p.interval} />
            </>
          )}
          {page === 6 && (
            <>
              <div className="port-list">
                {m?.groups.SPUSBDataType?.map((dev, i) => (
                  <div className="panel" key={i}>
                    <I.Usb weight="fill" size={20} />
                    <span>
                      {dev._name || "usb"}
                      <small>
                        {dev.location_id || dev.host_controller || ""}
                      </small>
                    </span>
                  </div>
                ))}
              </div>
              {hint(t(...copy.connectOneDeviceAtATime))}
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
          {page === 7 && (
            <div className="feature-row panel">
              <I.SpeakerHigh weight="fill" size={42} />
              <div>
                <h2>{t("audio devices", "аудиоустройства")}</h2>
                <p>
                  system_profiler ·{" "}
                  {m?.groups.SPAudioDataType?.length ?? unknown}
                </p>
              </div>
            </div>
          )}
          {page >= 7 && (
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
              title={
                advanced
                  ? key
                  : key.slice(2).replace("DataType", "").toLowerCase()
              }
              tools={<small>system_profiler</small>}
            >
              {m?.groups[key]?.length ? (
                m.groups[key].map((dev, i) => (
                  <details open={advanced || i === 0} key={i}>
                    <summary>{dev.sppci_model || dev._name || key}</summary>
                    {Object.entries(dev)
                      .filter(([k]) => k !== "_name")
                      .map(([k, v]) => (
                        <Row name={advanced ? k : label(k)} key={k}>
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
                                  t("yes", "да"),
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
            <button onClick={() => scan(false)}>{t(...copy.quickScan)}</button>
            <button onClick={() => run({ kind: "history" })}>
              {t(...copy.history)}
            </button>
          </div>
          <Section
            title={t(...copy.checks) + " · " + d.known + " / " + d.tests.length}
          >
            <p>{t(...copy.scorePassedCompleted100UnknownResults)}</p>
            <Checks tests={d.tests} t={t} status={status} go={go} />
          </Section>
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
          {hint(t(...copy.theActiveBootPartitionIsUnknown))}
          {m?.disks
            ?.filter((d) => !d.parent)
            .map((d) => {
              const children = m.disks!.filter((x) => x.parent === d.id);
              return (
                <Section
                  key={d.id}
                  title={d.id + " · " + M.size(d.bytes)}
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
      body = !r ? (
        prompt
      ) : (
        <Section title="OC / ACPI" tools={pick}>
          {r.acpi.length ? (
            r.acpi.map(([path, s, n, b]) => (
              <Row key={path} name={path}>
                {s} · {M.size(n)}
                {status(b)}
              </Row>
            ))
          ) : (
            <p>{empty}</p>
          )}
        </Section>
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
        <>
          <div className="buttons">
            {r ? (
              <button onClick={() => run({ kind: "backup" })}>
                {t(...copy.backUpEfiDetail)}
              </button>
            ) : (
              pick
            )}
            {reveal("backups")}
            {reveal("staging")}
          </div>
          <Section title={"SHA-256 · " + backups.length}>
            <p>{t(...copy.restoreVerifiesTheManifestAndWrites)}</p>
            {backups.map((id) => (
              <Row
                key={id}
                name={
                  <div>
                    {new Date(Number(id.split("-")[0]) * 1000).toLocaleString()}
                    <small>{id}</small>
                  </div>
                }
              >
                <button onClick={() => run({ kind: "verify", id })}>
                  {t(...copy.verify)}
                </button>
                <button onClick={() => run({ kind: "restore", id })}>
                  {t(...copy.restoreCopy)}
                </button>
              </Row>
            ))}
          </Section>
        </>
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
            <Row name="CPU">{m?.arch || unknown}</Row>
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
            <Row name={t(...copy.language)}>
              <select
                value={p.ru ? "ru" : "en"}
                onChange={(e) => save({ ru: e.target.value === "ru" })}
              >
                <option value="ru">русский</option>
                <option value="en">english</option>
              </select>
            </Row>
            {(
              ["advanced", "compact", "motion", "glass", "history"] as const
            ).map((key, i) => (
              <Row
                key={key}
                name={
                  [
                    t(...copy.advancedMode),
                    t(...copy.compactSidebar),
                    t(...copy.motion),
                    t(...copy.transparency),
                    t(...copy.saveScanCounts),
                  ][i]
                }
              >
                <button
                  role="switch"
                  aria-label={key}
                  aria-checked={p[key]}
                  onClick={() => save({ [key]: !p[key] })}
                >
                  <i />
                </button>
              </Row>
            ))}
            <Row name={t(...copy.monitorInterval)}>
              <select
                value={p.interval}
                onChange={(e) => save({ interval: +e.target.value })}
              >
                {[2, 5, 10, 30].map((v) => (
                  <option value={v} key={v}>
                    {v} s
                  </option>
                ))}
              </select>
            </Row>
          </Section>
          <Section title={t(...copy.storage)}>
            <Row name={root}>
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
          <small className="build">evytools · 0.1.1 · x86_64</small>
        </>
      );
      break;
  }
  return (
    <MotionConfig reducedMotion={p.motion ? "user" : "always"}>
      <div
        className={
          "app " +
          (p.compact ? "compact " : "") +
          (p.glass ? "" : "solid ") +
          (p.motion ? "" : "still")
        }
      >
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
          <nav aria-label={t("sections", "разделы")}>
            <div className="nav-scroll">
              {icons.slice(0, -1).map((Icon, i) => (
                <SidebarItem
                  key={i}
                  label={name(i)}
                  Icon={Icon}
                  gap={[4, 12, 14].includes(i)}
                  active={page === i}
                  onClick={() => go(i)}
                />
              ))}
            </div>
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
            {root && <ScanMenu t={t} scan={scan} busy={!!busy} />}
          </header>
          {notice && root && (
            <div role="alert" className={bad ? "notice error" : "notice"}>
              {bad ? <I.WarningCircle /> : <I.CheckCircle />}
              {bad ? msg(notice) : notice}
              <button
                aria-label={t("close", "закрыть")}
                onClick={() => tell("")}
              >
                <I.X />
              </button>
            </div>
          )}
          {busy && (
            <div role="status" className="notice progress">
              <I.Pulse />
              {busy === "scan"
                ? t(...copy.readingHardware)
                : t(...copy.working)}
              {[
                "scan",
                "updates",
                "folder",
                "zip",
                "backup",
                "restore",
                "compare",
              ].includes(busy) && (
                <button onClick={() => invoke("cancel")}>
                  {t(...copy.cancel)}
                </button>
              )}
            </div>
          )}
          <motion.div
            key={page}
            className={"content page-" + page}
            initial={p.motion && !reduced ? { opacity: 0, y: 4 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: p.motion && !reduced ? 0.22 : 0,
              ease: [0.2, 0.75, 0.25, 1],
            }}
          >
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
          </motion.div>
        </main>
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
                  "reports omit raw logs and paths. review backups before sharing.",
                  "в отчёте нет исходных логов и путей. проверьте копии перед отправкой.",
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
                {t("close", "закрыть")}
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
    </MotionConfig>
  );
}
