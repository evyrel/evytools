import { copy } from "./locales";
import { useState, useEffect, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { size, sample, type Log, firstDifference } from "./model";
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
  onClick,
  t,
}: {
  score: number | null;
  onClick: () => void;
  t: T;
}) {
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
        {score != null && score > 0 && (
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
            strokeDashoffset={2 * Math.PI * 72 * (1 - score / 100)}
            transform="rotate(-90 80 80)"
          />
        )}
      </svg>
      <strong>{score ?? "-"}</strong>
      <small>{t(...copy.outOf100)}</small>
    </button>
  );
}
export function Monitor({
  t,
  interval,
  compact = false,
}: {
  t: T;
  interval: number;
  compact?: boolean;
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
            {interval} {t("sec", "сек")}
          </small>
        ) : (
          <small>Mach · vm_stat · sysctl</small>
        )
      }
    >
      <div className="flow monitor">
        <div>
          <small>cpu</small>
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
      <Row
        name={compact ? t("free ram", "свободно ram") : t(...copy.freePagesRam)}
      >
        {size(data?.free)}
      </Row>
      {!compact && <Row name="swap">{data?.swap || "-"}</Row>}
      {!compact && (
        <Row name={t(...copy.freeSystemVolume)}>{size(data?.available)}</Row>
      )}
      <Row name={t(...copy.uptime)}>
        {data?.uptime != null
          ? Math.floor(data.uptime / 3600) +
            " h " +
            Math.floor((data.uptime % 3600) / 60) +
            " min"
          : "-"}
      </Row>
    </Section>
  );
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
          <Row key={k} name={k}>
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
              {hit[0]} · {hit[1]}
            </b>
            <p>
              {hit[3]
                ? /timeout/i.test(hit[2])
                  ? t(
                      "timeout. compare the preceding operation with a successful boot.",
                      "время ожидания истекло. сравните предыдущую операцию с успешной загрузкой.",
                    )
                  : t(
                      "error keyword. check nearby lines and the first difference before changing settings.",
                      "найдено ключевое слово ошибки. проверьте соседние события и первое отличие.",
                    )
                : t(
                    "no error keyword on this line.",
                    "в этой строке нет ключевых слов ошибки.",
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
                {alert && <I.WarningCircle />} {k}
              </b>
              <code>{s}</code>
            </button>
          ))}
        </div>
      </Section>
    </>
  );
}
