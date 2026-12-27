import { test, expect } from "vitest";
import { observations } from "../src/Evidence";
import { machine } from "../src/model";
test("missing hardware evidence remains unknown and device names are excluded", () => {
  const rows = observations(undefined, undefined, [], (en) => en);
  expect(rows.every((row) => row[2] === undefined)).toBe(true);
  const scan = machine.parse({
    cpu: "",
    arch: "",
    ram: "",
    os: "",
    cores: "4",
    threads: "8",
    stamp: 0,
    groups: { SPUSBDataType: [{ _name: "private" }] },
    nvram: null,
    disks: null,
  });
  const values = observations(scan, undefined, [], (_, ru) => ru);
  expect(values.find((row) => row[0] === "USB")?.[2]).toBe("1");
  expect(JSON.stringify(values)).not.toContain("private");
});
