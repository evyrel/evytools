import { test, expect } from "vitest";
import { cpuLoad } from "../src/telemetry";

test("CPU needs two complete, monotonic samples with elapsed ticks", () => {
  const first = [1, 2, 3, 4];
  expect(cpuLoad(first, [2, 3, 9, 6])).toBe(40);
  expect(cpuLoad(first, [1, 2, 4, 4])).toBe(0);
  for (const missing of [[], first, [2, 3, 4], [0, 3, 4, 5]])
    expect(cpuLoad(first, missing)).toBeNull();
});
