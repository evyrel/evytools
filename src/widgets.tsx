import { copy } from "./locales";
import { useState, useEffect, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  size,
  averages,
  sample,
  memoryPair,
  type Log,
  firstDifference,
} from "./model";
import * as I from "./icons";
export type T = (en: string, ru: string) => string;
export function Row({
  name,
  children,
}: {
  name: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="row">
      <span>{name}</span>
      <div>{children}</div>
    </div>
  );
}
export function Section({
  title,
  children,
  tools,
}: {
  title: ReactNode;
  children: ReactNode;
  tools?: ReactNode;
}) {
  return (
    <section>
      <div className="heading">
        <h2>{title}</h2>
        {tools}
      </div>
      <div className="panel">{children}</div>
    </section>
  );
}
export function Gauge({
  score,
  completed = 0,
  total = 9,
  onClick,
  t,
}: {
  score: number | null;
  completed?: number;
  total?: number;
  onClick: () => void;
  t: T;
}) {
  const arc = score ?? (completed * 100) / total;
  return (
    <button
      className="gauge"
      onClick={onClick}
      aria-label={t(...copy.viewChecks)}
    >
      <svg viewBox="0 0 160 160">
        <circle
          cx="80"
          cy="80"
          r="72"
          pathLength="100"
          strokeWidth="9"
          stroke="currentColor"
          opacity=".12"
          fill="none"
        />
        {arc > 0 && (
          <circle
            className="arc"
            cx="80"
            cy="80"
            r="72"
            strokeWidth="9"
            stroke="currentColor"
            strokeLinecap="round"
            fill="none"
            strokeDasharray={String(2 * Math.PI * 72)}
            strokeDashoffset={2 * Math.PI * 72 * (1 - arc / 100)}
            transform="rotate(-90 80 80)"
          />
        )}
      </svg>
      <strong>{score ?? completed}</strong>
      <small>
        {score == null ? t("of ", "из ") + total : t(...copy.outOf100)}
      </small>
    </button>
  );
}
function Readings({ t }: { t: T }) {
  const [rows, setRows] = useState<ReturnType<typeof averages.parse>>();
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const percentage = (n: number | null) =>
    n === null ? "-" : Math.round(n) + "%";
  async function refresh() {
    setLoading(true);
    setFailed(false);
    try {
      setRows(averages.parse(await invoke("averages")));
    } catch {
      setFailed(true);
      setRows(undefined);
    } finally {
      setLoading(false);
    }
  }
  return (
    <>
      <button disabled={loading} onClick={refresh}>
        {t("7-day history", "История за 7 дней")}
      </button>
      {failed && (
        <p role="alert">
          {t(
            "Cannot read history. Try again.",
            "Не удалось прочитать историю. Повторите попытку.",
          )}
        </p>
      )}
      {rows &&
        (rows.length === 0 ? (
          <p>
            {t(
              "No readings yet. Enable recording in settings and keep the overview or hardware page open.",
              "Замеров пока нет. Включите запись в настройках и оставьте открытым обзор или раздел оборудования.",
            )}
          </p>
        ) : (
          <>
            <p>
              {t(
                "24-hour averages ending at the time shown. CPU | GPU | RAM",
                "Средние за 24 часа до указанного времени. CPU | GPU | RAM",
              )}
            </p>
            {rows.map((row) => (
              <Row
                key={row.stamp}
                name={new Date(row.stamp * 1000).toLocaleString(
                  t("en-GB", "ru-RU"),
                  {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  },
                )}
              >
                {percentage(row.cpu)} | {percentage(row.gpu)} | {size(row.ram)}
              </Row>
            ))}
          </>
        ))}
    </>
  );
}

export function Monitor({
  t,
  interval,
  compact = false,
  ram,
}: {
  t: T;
  interval: number;
  compact?: boolean;
  ram?: number;
}) {
  const [data, set] = useState<ReturnType<typeof sample.parse>>();
  const [history, points] = useState<number[]>([]);
  useEffect(() => {
    let active = true,
      prev: number[] = [];
    let timer: number;
    async function tick() {
      if (!document.hidden) {
        try {
          const v = sample.parse(await invoke("sample"));
          if (!active) return;
          set(v);
          const d = v.ticks.map((n, i) => n - prev[i]),
            total = d.reduce((a, b) => a + b, 0);
          if (total > 0 && d.every((x) => x >= 0))
            points((h) => [
              ...h.slice(-59),
              Math.round(100 - (100 * d[2]) / total),
            ]);
          prev = v.ticks;
        } catch {
          if (!active) return;
          prev = [];
          points([]);
          set(undefined);
        }
      }
      if (active) timer = window.setTimeout(tick, interval * 1000);
    }
    void tick();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [interval]);
  return (
    <Section
      title={t(...copy.liveMonitor)}
      tools={
        compact ? (
          <small>
            {interval} {t("s", "с")}
          </small>
        ) : (
          <small>Mach · vm_stat · sysctl</small>
        )
      }
    >
      <div className="flow monitor">
        <div>
          <small>CPU</small>
          <h2>{history.length ? history.at(-1) + "%" : "-"}</h2>
        </div>
        <svg className="graph" viewBox="0 0 300 60" preserveAspectRatio="none">
          {history.map((v, i) => (
            <rect
              key={i}
              x={300 - (history.length - i) * 5}
              y={60 - v * 0.59}
              width={3}
              height={v * 0.59}
              fill="currentColor"
            >
              <title>{v}%</title>
            </rect>
          ))}
        </svg>
      </div>
      <Row name={<b>RAM ≈</b>}>{memoryPair(data?.memory.used, ram)}</Row>
      {!compact && (
        <>
          <p>
            {t(
              "Estimate from anonymous, wired and compressed pages. Free pages alone do not indicate memory pressure.",
              "Оценка по анонимным, закреплённым и сжатым страницам. Число свободных страниц само по себе не отражает нагрузку на память.",
            )}
          </p>
          {Object.entries({
            active: t("Active", "Активная"),
            inactive: t("Inactive", "Неактивная"),
            wired: t("Wired", "Закреплённая"),
            compressed: t("Compressed", "Сжатая"),
            free: t(...copy.freePagesRam),
          }).map(([key, label]) => (
            <Row key={key} name={label}>
              {size(data?.memory[key])}
            </Row>
          ))}
          <Row name="Swap">{size(data?.swap)}</Row>
          <Row name={t("Memory pressure", "Нагрузка на память")}>
            {data?.pressure === 1
              ? t("Normal", "Нормальная")
              : data?.pressure === 2
                ? t("Warning", "Повышенная")
                : data?.pressure === 4
                  ? t("Critical", "Критическая")
                  : "-"}
          </Row>
          <Row name={t("GPU load", "Загрузка GPU")}>
            {data?.gpu == null
              ? t("Unavailable", "Недоступно")
              : data.gpu + "%"}
          </Row>
          {data?.write_failed && (
            <p role="alert">
              {t("Cannot save readings", "Не удалось сохранить показатели")}
            </p>
          )}
          <Readings t={t} />
          <Row name={t("CPU temperature", "Температура CPU")}>
            {t("Unavailable", "Недоступно")}
          </Row>
        </>
      )}
      {!compact && (
        <Row name={t(...copy.freeSystemVolume)}>{size(data?.available)}</Row>
      )}
      <Row name={t(...copy.uptime)}>
        {data?.uptime != null
          ? Math.floor(data.uptime / 3600) +
            t(" h ", " ч ") +
            Math.floor((data.uptime % 3600) / 60) +
            t(" min", " мин")
          : "-"}
      </Row>
    </Section>
  );
}
function logLabel(s: string, t: T) {
  const keys: Record<string, string> = {
    acpi: "ACPI",
    usb: "USB",
    gpu: "GPU",
    efi: "EFI",
    apfs: "APFS",
    "oc:": "OC",
    "ocb:": "OCB",
    other: t("Other", "Прочее"),
    sleep: t("Sleep", "Сон"),
    wake: t("Wake", "Пробуждение"),
    kernel: t("Kernel", "Ядро"),
    panic: "Kernel panic",
    audio: t("Audio", "Звук"),
  };
  const [group, keyword] = s.split(" | ");
  return [keys[group] ?? group, keyword].filter(Boolean).join(" | ");
}
export function Logs({ logs, t }: { logs: Log[]; t: T }) {
  const [query, set] = useState(""),
    [only, toggle] = useState(false),
    [page, go] = useState(0);
  const [selected, focus] = useState<number>();
  const log = logs[0];
  if (!log) return null;
  const rows = log.lines.filter(
    (l) => (!only || l[3]) && l[2].toLowerCase().includes(query.toLowerCase()),
  );
  const hit = rows.find((r) => r[0] === selected);
  const diff = logs[1] ? firstDifference(logs[1], log) : -1;
  return (
    <>
      <Section
        title={t(...copy.events) + " · " + log.total}
        tools={<small>{t(...copy.keywordMatchesNotCauses)}</small>}
      >
        {Object.entries(log.repeats).map(([k, v]) => (
          <Row key={k} name={logLabel(k, t)}>
            {v}
          </Row>
        ))}
        {logs[1] && (
          <Row name={t(...copy.firstDifference)}>
            {diff < 0 ? (
              "-"
            ) : (
              <pre>
                {[logs[1].lines[diff]?.[2], log.lines[diff]?.[2]].join("\n")}
              </pre>
            )}
          </Row>
        )}
        <div className="flow">
          <input
            placeholder={t(...copy.filterLines)}
            value={query}
            onChange={(e) => {
              set(e.target.value);
              go(0);
            }}
          />
          <label>
            <input
              type="checkbox"
              checked={only}
              onChange={() => {
                toggle(!only);
                go(0);
              }}
            />
            {t(...copy.matchesOnly)}
          </label>
          <button disabled={!page} onClick={() => go(page - 1)}>
            ‹
          </button>
          {page + 1}
          <button
            disabled={(page + 1) * 100 >= rows.length}
            onClick={() => go(page + 1)}
          >
            ›
          </button>
        </div>
        {log.total > log.lines.length && (
          <p>{t(...copy.showingFirst10000Entries)}</p>
        )}
        {hit && (
          <div className="panel log-hint">
            <b>
              {hit[0]} · {logLabel(hit[1], t)}
            </b>
            <p>
              {hit[3]
                ? /timeout/i.test(hit[2])
                  ? t(
                      "Timeout. Compare the preceding operation with a successful boot.",
                      "Время ожидания истекло. Сравните предыдущую операцию с успешной загрузкой.",
                    )
                  : t(
                      "Error keyword. Check nearby lines and the first difference before changing settings.",
                      "Найдено ключевое слово ошибки. Проверьте соседние события и первое отличие.",
                    )
                : t(
                    "No error keyword on this line.",
                    "В этой строке нет ключевых слов ошибки.",
                  )}
            </p>
          </div>
        )}
        <div className="timeline">
          {rows.slice(page * 100, page * 100 + 100).map(([n, k, s, alert]) => (
            <button
              className={n === selected ? "active" : ""}
              key={n}
              onClick={() => focus(n)}
            >
              <small>{n}</small>
              <b>
                {alert && <I.WarningCircle />} {logLabel(k, t)}
              </b>
              <code>{s}</code>
            </button>
          ))}
        </div>
      </Section>
    </>
  );
}
