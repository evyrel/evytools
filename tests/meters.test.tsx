import { render } from "@testing-library/react";
import { expect, test } from "vitest";
import { Gauge } from "../src/meters";
test("gauge distinguishes unavailable data, zero and full utilization", () => {
  const dial = (value: number | null) => (
    <Gauge value={value} animate={false} label="Load" reason="Unavailable" />
  );
  const { container, rerender } = render(dial(null));
  expect(container.textContent).toContain("N/A");
  expect(container.querySelectorAll("line")).toHaveLength(32);
  for (const value of [0, 50, 100]) {
    rerender(dial(value));
    expect(container.textContent).toContain(value + "%");
    expect(
      container.querySelectorAll('line[stroke="var(--lit)"]'),
    ).toHaveLength((32 * value) / 100);
  }
});
