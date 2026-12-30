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
  metrics: bool.default(false),
  dense: bool.default(false),
  large: bool.default(false),
  dim: bool.default(false),
  interval: z
    .union([z.literal(2), z.literal(5), z.literal(10), z.literal(30)])
    .catch(5),
});
export type Prefs = z.infer<typeof prefs>;
export const start = z.object({
  prefs: prefs.nullable(),
  fresh: bool.default(false),
  page: num.int().min(0).max(18).catch(0),
  path: str,
  backups: z.array(str),
});
const dictionary = z.record(str, str);
export const machine = z.object({
  cpu: str,
  volumes: z.array(str.regex(/^disk[0-9]+(?:s[0-9]+)*$/)).default([]),
  frequency: num.positive().nullish(),
  solid_state: bool.nullish(),
  cores: str,
  threads: str,
  ram: str,
  os: str,
  arch: str,
  full: bool.default(false),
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
        model: str.default(""),
        smart: str,
        ssd: bool.nullish(),
        physical: bool.nullish(),
        external: bool.nullable(),
        free: num.nullable(),
        fs: str,
      }),
    )
    .nullable(),
  power: z.record(str, num).default({}),
  groups: z.record(str, z.array(dictionary)),
  nvram: dictionary.nullable(),
});
export const issues = z.array(z.tuple([str, str]));
export const validation = z.tuple([bool, str]);
export const candidate = z.object({
  id: str,
  issues,
  validation: validation.nullable(),
  unavailable: str.nullish(),
  backup: str.optional(),
  digest: str.optional(),
});
const entries = z.array(z.tuple([z.array(str), str, str]));
export const preview = z.object({
  entries,
  containers: entries,
  digest: str,
  changes: z.array(z.tuple([str, str])),
  truncated: bool,
});
export type Preview = z.infer<typeof preview>;
export const manifest = z.object({
  id: str,
  stamp: num,
  source: str,
  version: str.nullable(),
  reason: str,
  name: str,
  comment: str,
  files: dictionary,
  dirs: z.array(str),
  verified: z.literal(true),
});
export type Manifest = z.infer<typeof manifest>;
export const review = z.object({
  version: str.nullable(),
  files: dictionary,
  issues,
  entries,
  containers: entries.default([]),
  truncated: bool.default(false),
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
export const averages = z
  .array(
    z.object({
      stamp: num.int().nonnegative(),
      count: num.int().positive(),
      cpu: num.min(0).max(100).nullable(),
      gpu: num.min(0).max(100).nullable(),
      ram: num.nonnegative().nullable(),
    }),
  )
  .max(7);
export const sample = z.object({
  cpu_c: num.int().min(1).max(125).nullish().catch(null),
  gpu_c: num.int().min(1).max(150).nullish().catch(null),
  gpu: num.min(0).max(100).nullish(),
  write_failed: bool.optional(),
  ticks: z.array(num),
  memory: z.record(str, num),
  pressure: num.nullable(),
  swap: num.nullable(),
  uptime: num.nullable(),
  available: num.nullable(),
  capacity: num.positive().nullish(),
});
const line = z.tuple([num, str, str, bool]);
const side = z.tuple([num, str]);
export const logPage = z.object({
  count: num.int().nonnegative(),
  lines: z.array(line).max(100),
});
export const trace = z
  .object({
    id: str,
    report: z.object({
      total: num.int().nonnegative(),
      repeats: z.record(str, num),
      lines: z.array(line).max(100),
      sleep: z.array(side).max(50),
      difference: z.tuple([side.nullable(), side.nullable()]).nullable(),
    }),
  })
  .transform(({ id, report }) => ({ id, ...report }));
export type Machine = z.infer<typeof machine>;
export type Review = z.infer<typeof review>;
export type Log = z.infer<typeof trace>;
export type Edit = {
  path: string[];
  value: string;
  op?: "add" | "remove";
  kind?: string;
};
export const size = (n?: number | null) => {
  if (n == null || !Number.isFinite(n)) return "-";
  const i = Math.min(4, Math.floor(Math.log2(Math.max(1, n)) / 10));
  return (
    Number((n / 1024 ** i).toFixed(1)) +
    " " +
    ["B", "KiB", "MiB", "GiB", "TiB"][i]
  );
};
function smartResult(disks: Machine["disks"] | undefined) {
  const drives = disks?.filter((d) => !d.parent && d.physical !== false);
  if (!drives?.length) return undefined;
  if (drives.some((d) => d.physical && d.smart === "Failing")) return false;
  return drives.every((d) => d.physical && d.smart === "Verified")
    ? true
    : undefined;
}

export function diagnose(m?: Machine, r?: Review) {
  const config =
    r &&
    !!r.files["OC/config.plist"] &&
    !r.issues.some(
      ([k, path]) =>
        ["dictionary", "array", "enabled", "path"].includes(k) ||
        (k === "plist" && path === "OC/config.plist"),
    );
  const optional = config ? null : undefined;
  const tests: [string, boolean | undefined | null, string][] = [
    [
      "architecture",
      m?.arch ? m.arch === "x86_64" : undefined,
      m?.arch || "sysctl",
    ],
    [
      "macOS",
      m && /^\d+(\.\d+){0,2}$/.test(m.os)
        ? parseInt(m.os, 10) >= 12
        : undefined,
      m?.os || "sw_vers",
    ],
    ["SMART", smartResult(m?.disks), "diskutil"],
    ["EFI", r ? !!r.files["BOOT/BOOTx64.efi"] : undefined, "BOOT/BOOTx64.efi"],
    [
      "OpenCore",
      r ? !!r.files["OC/OpenCore.efi"] : undefined,
      "OC/OpenCore.efi",
    ],
    ["config.plist", config, "OC/config.plist"],
    ["ACPI", r?.acpi.length ? r.acpi.every((a) => a[3]) : optional, "OC/ACPI"],
    [
      "kext",
      r?.issues.some(
        ([k, path]) =>
          ["dependency", "unlisted"].includes(k) ||
          path.startsWith("OC/Kexts/") ||
          path.includes(".kext"),
      )
        ? false
        : r?.kexts.length
          ? true
          : optional,
      "Info.plist",
    ],
    [
      "OC/Add",
      r && (config || r.entries.length)
        ? !r.issues.some(([k]) => ["missing", "duplicate"].includes(k))
        : undefined,
      "config.plist",
    ],
  ];
  const known = tests.filter((t) => typeof t[1] === "boolean");
  const applicable = tests.filter(([, b]) => b !== null).length;
  const pending = applicable - known.length;
  const failed = known.filter((t) => !t[1]).length;
  return {
    tests,
    known: known.length,
    failed,
    applicable,
    pending,
    passed: known.length - failed,
    score:
      m?.full && pending === 0 && applicable > 0
        ? Math.round((100 * (applicable - failed)) / applicable)
        : null,
  };
}
export function memoryPair(used?: number, total?: number) {
  if (used == null || !Number.isFinite(total) || !total || used > total)
    return "-";
  return (
    (used / 2 ** 30).toFixed(1) +
    " | " +
    Number((total / 2 ** 30).toFixed(1)) +
    " GiB"
  );
}
