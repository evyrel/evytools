import { expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  diagnose,
  machine,
  trace,
  size,
  review,
  memoryPair,
} from "../src/model";
import { Health } from "../src/meters";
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
  expect(diagnose(v)).toMatchObject({ score: null, known: 2, failed: 1 });
  expect(size(null)).toBe("-");
  expect(size(0)).toBe("0 B");
  expect(size(1073741824)).toBe("1 GiB");
});
test("localized score opens checks", () => {
  let clicked = false;
  render(
    <Health
      score={null}
      t={(_, ru) => ru}
      onClick={() => {
        clicked = true;
      }}
    />,
  );
  screen.getByRole("button", { name: "Открыть проверки" }).click();
  expect(clicked).toBe(true);
  for (const pair of [
    ...names,
    ...Object.values(messages),
    ...Object.values(copy),
  ])
    expect(pair.every(Boolean)).toBe(true);
});
test("log response retains the original line numbers and a missing comparison side", () => {
  const report = {
    total: 10001,
    repeats: {},
    lines: [],
    sleep: [[10001, "Wake"]],
    difference: [null, [10001, "Wake"]],
  };
  const parsed = trace.parse({ id: "a", report });
  expect(parsed.difference?.[0]).toBeNull();
  expect(parsed.sleep[0][0]).toBe(10001);
  expect(
    trace.safeParse({
      id: "a",
      report: { ...report, lines: Array(101).fill([1, "oc", "text", false]) },
    }).success,
  ).toBe(false);
});
test("a partial scan cannot return a perfect score", () => {
  const m = machine.parse({
    cpu: "",
    os: "15",
    arch: "x86_64",
    full: true,
    groups: {},
    nvram: null,
    ram: "",
    threads: "",
    cores: "",
    stamp: 0,
    disks: [
      {
        id: "disk0",
        parent: "",
        format: "GPT",
        bytes: 1,
        mounted: false,
        uuid: "",
        smart: "Verified",
        physical: true,
        external: false,
        free: null,
        fs: "",
      },
    ],
  });
  expect(diagnose(m)).toMatchObject({
    score: null,
    known: 3,
    pending: 6,
    failed: 0,
  });
  const r = review.parse({
    version: null,
    files: {
      "BOOT/BOOTx64.efi": "a",
      "OC/OpenCore.efi": "b",
      "OC/config.plist": "c",
    },
    issues: [],
    entries: [],
    acpi: [],
    kexts: [],
  });
  expect(diagnose(m, r)).toMatchObject({ score: 100, known: 7, applicable: 7 });
  expect(diagnose({ ...m, full: false }, r).score).toBeNull();
  const drive = m.disks![0];
  const second = { ...drive, id: "disk1" };
  const withDisks = (...disks: (typeof drive)[]) =>
    diagnose({ ...m, disks }, r).score;
  expect(withDisks()).toBeNull();
  expect(withDisks({ ...drive, physical: false })).toBeNull();
  expect(withDisks(drive, { ...second, physical: null })).toBeNull();
  expect(withDisks(drive, { ...second, smart: "" })).toBeNull();
  expect(withDisks(drive, { ...second, smart: "Not Supported" })).toBeNull();
  expect(withDisks(drive, { ...second, smart: "Failing" })).toBe(86);
  expect(withDisks(drive, { ...second, physical: false, smart: "" })).toBe(100);
  expect(withDisks(drive, { ...second, parent: "disk0", smart: "" })).toBe(100);
  expect(diagnose({ ...m, os: "15.invalid" }, r).score).toBeNull();
  r.issues.push(["plist", "OC/Kexts/Bad.kext/Contents/Info.plist"]);
  expect(
    diagnose(m, r)
      .tests.slice(5, 8)
      .map(([, result]) => result),
  ).toEqual([true, null, false]);
  r.issues.pop();
  r.acpi.push(["test", "SSDT", 1, true]);
  r.kexts.push({
    name: "A.kext",
    id: "a",
    arch: "",
    deps: [],
    enabled: true,
    min: "",
    version: "",
  });
  expect(diagnose(m, r)).toMatchObject({ score: 100, known: 9 });
  r.acpi[0][3] = false;
  expect(diagnose(m, r)).toMatchObject({ score: 89, failed: 1 });
  m.disks = null;
  expect(diagnose(m, r)).toMatchObject({ score: null, pending: 1 });
});
test("memory units use binary scaling", () => {
  expect(memoryPair(8.2 * 2 ** 30, 16 * 2 ** 30)).toBe("8.2 | 16 GiB");
  expect(memoryPair(undefined, 2 ** 30)).toBe("-");
  expect(memoryPair(3, 2)).toBe("-");
  expect(size(2 ** 20)).toBe("1 MiB");
});
test("localized copy preserves technical spelling", () => {
  for (const pair of [
    ...names,
    ...Object.values(copy),
    ...Object.values(messages),
  ]) {
    for (const value of pair) {
      expect(value).not.toMatch(
        /\b(?:efi|acpi|nvram|usb|cpu|gpu|ram|vram|zip|txt|MacOS|Opencore|Kext)\b| \/ /u,
      );
      expect(value).toMatch(/^(?:[A-ZА-ЯЁ]|macOS|ocvalidate|kext)/u);
    }
  }
});
