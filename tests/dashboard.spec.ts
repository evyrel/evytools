import { test, expect } from "@playwright/test";

test("telemetry pauses when hidden and restarts with a fresh baseline", async ({
  page,
}) => {
  await page.clock.install();
  await page.addInitScript(() => {
    let samples = 0;
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      value: {
        invoke: async (
          cmd: string,
          {
            action,
            volume,
          }: { action?: { kind: string }; volume?: string } = {},
        ) => {
          if (cmd === "sample") {
            const n = ++samples;
            document.body.dataset.samples = String(n);
            return {
              ticks: [n, n, n * 6, n * 2],
              cpu_c: n === 2 ? 42 : -20,
              gpu_c: n === 1 ? 61 : 255,
              gpu: n === 1 ? 0 : null,
              memory: { used: 50 },
              pressure: null,
              swap: null,
              uptime: 1,
              capacity: 100,
              available: volume === "disk4s1" ? 80 : 0,
            };
          }
          if (action?.kind === "start")
            return { path: "/test", prefs: null, backups: [] };
          if (action?.kind === "scan")
            return {
              cpu: "fixture",
              cores: "2",
              threads: "4",
              ram: "100",
              os: "15",
              arch: "x86_64",
              stamp: 1,
              disks: [],
              volumes: ["disk4s1"],
              groups: {},
              nvram: null,
            };
          return null;
        },
      },
    });
  });
  await page.goto("/");
  const values = page.locator(".dial strong");
  await expect(values).toHaveText(["N/A", "0%", "50%", "100%"]);
  await expect(page.getByText(/61 °C/)).toBeVisible();
  await page.clock.fastForward(31000);
  await expect(page.getByText(/42 °C/)).toBeVisible();
  await expect(page.getByText(/255 °C/)).toHaveCount(0);
  await expect(values).toHaveText(["40%", "N/A", "50%", "100%"]);
  const visibility = async (hidden: boolean) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        value: hidden,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  await visibility(true);
  const last = await page.locator("body").getAttribute("data-samples");
  await page.clock.fastForward(65000);
  expect(await page.locator("body").getAttribute("data-samples")).toBe(last);
  await visibility(false);
  await expect(page.getByText(/42 °C/)).toHaveCount(0);
  await expect(values.first()).toHaveText("N/A");
  await page.clock.fastForward(31000);
  await expect(values.first()).toHaveText("40%");
  if (!(await page.locator(".more").evaluate((e) => e.hasAttribute("open"))))
    await page.locator(".more summary").click();
  await expect(page.getByText(/-20 °C/)).toHaveCount(0);
  await page.locator("nav button").filter({ hasText: "Disks" }).click();
  await page.getByLabel("Monitored volume").selectOption("disk4s1");
  await page.locator("nav button").first().click();
  await expect(values.last()).toHaveText("20%");
  await expect(page.getByText(/disk4s1/)).toBeVisible();
});

test("OpenCore shortcut separates running and imported versions", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      value: {
        invoke: async (
          _cmd: string,
          { action }: { action?: { kind: string; digest?: string } } = {},
        ) => {
          if (action?.kind === "start")
            return { path: "/test", prefs: null, backups: [] };
          if (action?.kind === "scan")
            return {
              cpu: "fixture",
              cores: "2",
              threads: "4",
              ram: "100",
              os: "15",
              arch: "x86_64",
              stamp: 1,
              disks: [],
              groups: {},
              nvram: {
                "opencore-version": "REL-108",
                "boot-args": "-v keepsyms=1",
              },
            };
          if (action?.kind === "backups") return ["backup-id"];
          if (action?.kind === "kextUpdate")
            return {
              digest: "a".repeat(64),
              archive: "b".repeat(64),
              changes: [["Lilu.kext", "1.7.1", "1.7.2"]],
              paths: { "OC/Kexts/Lilu.kext/Contents/Info.plist": "~" },
              issues: [],
              saved:
                action.digest === "a".repeat(64)
                  ? ["backup-id", "stage-id"]
                  : null,
            };
          if (action?.kind === "folder")
            return {
              version: "1.0.7",
              files: { "OC/config.plist": "fixture" },
              issues: [],
              entries: [
                [
                  [
                    "NVRAM",
                    "Add",
                    "7C436110-AB2A-4BBB-A880-FE41995C9F82",
                    "boot-args",
                  ],
                  "string",
                  "-v",
                ],
              ],
              containers: [[["Kernel"], "dictionary", "0"]],
              kexts: [
                {
                  name: "Lilu.kext",
                  id: "as.vit9696.Lilu",
                  version: "1.7.1",
                  min: "",
                  arch: "x86_64",
                  deps: [],
                  enabled: true,
                },
              ],
              acpi: [],
            };
          return null;
        },
      },
    });
  });
  await page.goto("/");
  await page.locator(".shortcuts button").nth(2).click();
  await expect(page.getByText("REL-108", { exact: true })).toBeVisible();
  await page.locator(".empty button.primary").click();
  await expect(page.locator(".tabs button.active")).toHaveText("OpenCore");
  await expect(page.getByText("REL-108", { exact: true })).toBeVisible();
  await expect(page.getByText("1.0.7", { exact: true })).toBeVisible();
  await expect(page.getByText("1 / 2 observed flags matched")).toBeVisible();
  await page.getByRole("button", { name: "Boot logs", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("Boot");
  await page.locator("nav button").filter({ hasText: "kext" }).click();
  await page.getByText("Check release ZIP").click();
  await expect(page.getByText("1.7.1 → 1.7.2")).toBeVisible();
  await expect(page.getByText("stage-id")).toHaveCount(0);
  await page.getByText("Back up and stage").click();
  await expect(page.getByText("stage-id")).toBeVisible();
});
