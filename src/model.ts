import { z } from "zod";
const str = z.string(),
  num = z.number(),
  bool = z.boolean();
export const prefs = z.object({
  ru: bool,
  glass: bool,
  advanced: bool,
  motion: bool,
  compact: bool,
  history: bool,
  interval: num,
});
export type Prefs = z.infer<typeof prefs>;
export const start = z.object({
  prefs: prefs.nullable(),
  path: str,
  backups: z.array(str),
});
const dictionary = z.record(str, str);
export const machine = z.object({
  cpu: str,
  cores: str,
  threads: str,
  ram: str,
  os: str,
  arch: str,
  stamp: num,
  disks: z
    .array(
      z.object({
        id: str,
        parent: str,
        format: str,
        bytes: num,
        mounted: bool,
        mount: str.optional(),
        uuid: str,
        smart: str,
        external: bool.nullable(),
        free: num.nullable(),
        fs: str,
      }),
    )
    .nullable(),
  groups: z.record(str, z.array(dictionary)),
  nvram: dictionary.nullable(),
});
export const issues = z.array(z.tuple([str, str]));
export const validation = z.tuple([bool, str]);
export const candidate = z.object({
  id: str,
  issues,
  validation: validation.nullable(),
});
export const review = z.object({
  version: str.nullable(),
  files: dictionary,
  issues,
  entries: z.array(z.tuple([z.array(str), str, str])),
  kexts: z.array(
    z.object({
      name: str,
      id: str,
      version: str,
      min: str,
      arch: str,
      deps: z.array(str),
      enabled: bool.nullable(),
    }),
  ),
  acpi: z.array(z.tuple([str, str, num, bool])),
});
export const sample = z.object({
  ticks: z.array(num),
  free: num.nullable(),
  swap: str,
  uptime: num.nullable(),
  available: num.nullable(),
});
export const trace = z.object({
  total: num,
  repeats: z.record(str, num),
  lines: z.array(z.tuple([num, str, str, bool])),
});
export type Machine = z.infer<typeof machine>;
export type Review = z.infer<typeof review>;
export type Log = z.infer<typeof trace>;
export type Edit = { path: string[]; value: string };
export const size = (n?: number | null) => {
  if (n == null || !Number.isFinite(n)) return "-";
  const i = Math.min(4, Math.floor(Math.log2(Math.max(1, n)) / 10));
  return (
    Number((n / 1024 ** i).toFixed(1)) +
    " " +
    ["B", "KiB", "MiB", "GiB", "TiB"][i]
  );
};
export function diagnose(m?: Machine, r?: Review) {
  const tests: [string, boolean | undefined, string][] = [
    [
      "architecture",
      m?.arch ? m.arch === "x86_64" : undefined,
      m?.arch || "sysctl",
    ],
    ["macOS", m?.os ? parseInt(m.os) >= 12 : undefined, m?.os || "sw_vers"],
    [
      "SMART",
      m?.disks?.some((d) => d.smart === "Failing")
        ? false
        : m?.disks?.some((d) => d.smart === "Verified")
          ? true
          : undefined,
      "diskutil",
    ],
    ["EFI", r ? !!r.files["BOOT/BOOTx64.efi"] : undefined, "BOOT/BOOTx64.efi"],
    [
      "OpenCore",
      r ? !!r.files["OC/OpenCore.efi"] : undefined,
      "OC/OpenCore.efi",
    ],
    [
      "config.plist",
      r
        ? !!r.files["OC/config.plist"] &&
          !r.issues.some(([k]) =>
            ["dictionary", "array", "enabled", "path", "plist"].includes(k),
          )
        : undefined,
      "plist",
    ],
    ["ACPI", r?.acpi.length ? r.acpi.every((a) => a[3]) : undefined, "AML"],
    [
      "kext",
      r?.kexts.length
        ? !r.issues.some(
            ([k, s]) =>
              k === "dependency" || k === "duplicate" || s.includes(".kext"),
          )
        : undefined,
      "Info.plist",
    ],
    [
      "OC/Add",
      r?.entries.length ? !r.issues.some(([k]) => k === "missing") : undefined,
      "config.plist",
    ],
  ];
  const known = tests.filter((t) => t[1] !== undefined);
  const failed = known.filter((t) => !t[1]).length;
  return {
    tests,
    known: known.length,
    failed,
    score: known.length ? Math.round(100 * (1 - failed / known.length)) : null,
  };
}
export function firstDifference(a: Log, b: Log) {
  const clean = (s: string) => s.replace(/^(\d+:\d+\s+)+/, "");
  const n = Math.max(a.lines.length, b.lines.length);
  for (let i = 0; i < n; i++)
    if (clean(a.lines[i]?.[2] ?? "") !== clean(b.lines[i]?.[2] ?? "")) return i;
  return -1;
}
