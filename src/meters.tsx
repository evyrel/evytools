import { useEffect, useRef, useState } from "react";
import * as I from "./icons";
import { copy } from "./locales";
import type { T } from "./widgets";

const rays = Array.from({ length: 32 }, (_, i) => (180 * i) / 31);
function useReading(value: number | null, animate: boolean) {
  const current = useRef(value);
  const [display, set] = useState(value);
  useEffect(() => {
    const start = current.current;
    if (!animate || start === null || value === null || start === value) {
      current.current = value;
      set(value);
      return;
    }
    let frame: number;
    const from = performance.now();
    function step(time: number) {
      const ratio = Math.min(1, Math.max(0, (time - from) / 400));
      const next = Math.round(
        Number(start) +
          (Number(value) - Number(start)) * (1 - (1 - ratio) ** 3),
      );
      if (current.current !== next) {
        current.current = next;
        set(next);
      }
      if (ratio < 1) frame = requestAnimationFrame(step);
    }
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, animate]);
  return value === null ? null : (display ?? value);
}

export function Gauge({
  value,
  label,
  animate,
  reason,
}: {
  value: number | null;
  label: string;
  animate: boolean;
  reason: string;
}) {
  const n = useReading(value, animate);
  return (
    <span className="dial" title={n === null ? reason : label}>
      <svg viewBox="0 0 386 195" aria-hidden="true">
        {rays.map((angle, i) => (
          <line
            key={angle}
            x1="2"
            y1="193"
            x2="53"
            y2="193"
            transform={`rotate(${angle} 193 193)`}
            stroke={
              i < Math.round(((n ?? 0) * 32) / 100)
                ? "var(--lit)"
                : "var(--selection)"
            }
            strokeWidth="2.8"
          />
        ))}
      </svg>
      <strong>
        {n ?? "N/A"}
        {n !== null && <sup>%</sup>}
      </strong>
      <span>{n === null ? reason : label}</span>
    </span>
  );
}

export function Health({
  score,
  completed = 0,
  total = 9,
  t,
  onClick,
  animate = false,
}: {
  score: number | null;
  completed?: number;
  total?: number;
  t: T;
  onClick: () => void;
  animate?: boolean;
}) {
  const n = useReading(score, animate);
  const level = n ?? (total ? (100 * completed) / total : 0);
  const status =
    n === null
      ? t("Coverage", "Охват")
      : n === 100
        ? t("Good", "Норма")
        : t("Review", "Проверить");
  return (
    <button
      className="health"
      onClick={onClick}
      aria-label={t(...copy.viewChecks)}
      aria-describedby="health-reading"
    >
      <span>
        <I.Heart />
        {t("Health", "Здоровье")}
      </span>
      <span className="pill">{status}</span>
      <span className="scale">
        <span className="track">
          <span style={{ height: level + "%" }} />
        </span>
        <svg viewBox="0 0 30 496" preserveAspectRatio="none" aria-hidden="true">
          {Array.from({ length: 40 }, (_, i) => (
            <line
              key={i}
              x1="0"
              x2={i % 5 ? 14 : 27}
              y1={6 + i * 12.4}
              y2={6 + i * 12.4}
              strokeWidth="2"
              stroke={40 - i <= Math.round(level * 0.4) ? "var(--lit)" : "#555"}
            />
          ))}
        </svg>
        <strong
          id="health-reading"
          style={{ top: Math.min(92, 100 - level) + "%" }}
        >
          {n === null ? completed + "/" + total : n + "%"}
        </strong>
      </span>
    </button>
  );
}
