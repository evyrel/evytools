import { test, expect } from "vitest";
import { sectionChecks, compareVersions } from "../src/OpenCore";
import { review } from "../src/model";

test("numeric versions reject ambiguous tags", () => {
  expect(compareVersions("v1.10.0", "1.9")).toBe(1);
  expect(compareVersions("1.0", "1")).toBe(0);
  expect(compareVersions("14.3", "15")).toBe(-1);
  expect(compareVersions("1.0-beta", "1")).toBeNull();
});
test("a partial index cannot establish a missing dictionary", () => {
  const input = review.parse({
    entries: [[["Kernel", "Add", "0"], "string", "a"]],
    containers: [
      [["Kernel"], "dictionary", "1"],
      [["ACPI"], "array", "0"],
    ],
    kexts: [],
    acpi: [],
    issues: [],
    files: {},
    version: null,
  });
  expect(sectionChecks(input).find((s) => s.name === "Kernel")).toEqual({
    name: "Kernel",
    valid: true,
    count: 1,
  });
  expect(sectionChecks(input)[0].valid).toBe(false);
  expect(sectionChecks(input)[1].valid).toBe(false);
  expect(sectionChecks({ ...input, truncated: true })[1].valid).toBeUndefined();
});
