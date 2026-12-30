import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { sample } from "./model";

export function cpuLoad(previous: number[], current: number[]) {
  if (previous.length !== 4 || current.length !== 4) return null;
  const delta = current.map((n, i) => n - previous[i]);
  const total = delta.reduce((a, b) => a + b, 0);
  return total > 0 && delta.every((n) => n >= 0)
    ? Math.round(100 - (100 * delta[2]) / total)
    : null;
}

export function useTelemetry(interval: number, volume?: string) {
  const [data, set] = useState<ReturnType<typeof sample.parse>>();
  const [history, points] = useState<number[]>([]);
  useEffect(() => {
    let disposed = false,
      pending = false,
      previous: number[] = [];
    let timer: number;
    async function tick() {
      clearTimeout(timer);
      if (
        disposed ||
        pending ||
        (import.meta.env.MODE !== "visual-qa" && document.hidden)
      )
        return;
      pending = true;
      try {
        const reading = sample.parse(
          await invoke("sample", { volume: volume || null }),
        );
        if (
          disposed ||
          (import.meta.env.MODE !== "visual-qa" && document.hidden)
        )
          return;
        const load = cpuLoad(previous, reading.ticks);
        previous = reading.ticks;
        set(reading);
        points((values) => (load === null ? [] : [...values.slice(-59), load]));
      } catch {
        if (disposed) return;
        previous = [];
        points([]);
        set(undefined);
      } finally {
        pending = false;
        if (
          !disposed &&
          (import.meta.env.MODE === "visual-qa" || !document.hidden)
        )
          timer = window.setTimeout(tick, Math.max(2, interval) * 1000);
      }
    }
    function visibility() {
      previous = [];
      points([]);
      set(undefined);
      void tick();
    }
    document.addEventListener("visibilitychange", visibility);
    void tick();
    return () => {
      disposed = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [interval, volume]);
  return { data, history };
}
