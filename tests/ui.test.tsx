import { expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import { diagnose, machine, firstDifference, size } from "../src/model";
import { Gauge } from "../src/widgets";
import { names, messages, copy } from "../src/locales";
test("unknown results carry no penalty", () => {
  expect(diagnose().score).toBeNull();
  const v = machine.parse({
    cpu: "",
    os: "15",
    arch: "arm64",
    groups: {},
    disks: null,
    nvram: null,
    ram: "",
    threads: "",
    cores: "",
    stamp: 0,
  });
  expect(diagnose(v)).toMatchObject({ score: 50, known: 2, failed: 1 });
  expect(size(null)).toBe("-");
  expect(size(0)).toBe("0 B");
  expect(size(1073741824)).toBe("1 GiB");
});
test("localized score opens checks", () => {
  let clicked = false;
  render(
    <Gauge
      score={null}
      t={(_, ru) => ru}
      onClick={() => {
        clicked = true;
      }}
    />,
  );
  screen.getByRole("button", { name: "открыть проверки" }).click();
  expect(clicked).toBe(true);
  for (const pair of [
    ...names,
    ...Object.values(messages),
    ...Object.values(copy),
  ])
    expect(pair.every(Boolean)).toBe(true);
});
test("compare ignores time prefix", () => {
  expect(
    firstDifference(
      { total: 1, lines: [[1, "oc", "00:013 OC", false]], repeats: {} },
      { total: 1, lines: [[1, "oc", "00:045 OC", false]], repeats: {} },
    ),
  ).toBe(-1);
});
