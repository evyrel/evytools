import { test, expect } from "@playwright/test";
for (const [width, height] of [
  [900, 620],
  [1180, 780],
  [1240, 800],
  [1920, 1080],
])
  test("navigation " + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => {
      Object.defineProperty(window, "__TAURI_INTERNALS__", {
        value: {
          invoke: async (
            _cmd: string,
            { action }: { action?: { kind: string } } = {},
          ) => {
            if (_cmd === "averages")
              return [
                {
                  stamp: 172800,
                  count: 2,
                  cpu: 16,
                  gpu: null,
                  ram: 1073741824,
                },
              ];
            if (action?.kind === "start")
              return { path: "/fixture", prefs: null, backups: [] };
            if (action?.kind === "scan")
              return {
                cpu: "test",
                cores: "4",
                threads: "8",
                ram: "8589934592",
                os: "15",
                arch: "x86_64",
                stamp: 1,
                disks: [],
                groups: {
                  SPDisplaysDataType: [
                    {
                      sppci_model: "GPU",
                      spdisplays_metal: "spdisplays_metal2",
                    },
                  ],
                },
                nvram: {},
              };
            return null;
          },
        },
      });
    });
    await page.goto("/");
    await expect(page.locator(".health")).toContainText("Coverage");
    await expect(page.locator(".health strong")).toHaveText("2/9");
    await expect(page.locator(".meter")).toHaveCount(4);
    await expect(page.locator(".dial line")).toHaveCount(128);
    await expect(page.locator(".shortcuts button")).toHaveCount(4);
    await expect(page.locator("nav button")).toHaveCount(19);
    await expect(page.locator(".dial strong").first()).toHaveCSS(
      "font-variant-numeric",
      "tabular-nums",
    );
    expect(
      await page
        .locator(".deck")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true);
    await page.locator(".meter").nth(1).click();
    await expect(
      page.getByText("Metal 2", { exact: true }).first(),
    ).toBeVisible();
    await page.locator("nav button").first().click();
    await page.locator(".health").click();
    await expect(page.getByText("Diagnostics incomplete")).toBeVisible();
    await page.locator("nav button").first().click();
    await expect(page.locator("nav button").first()).toHaveCSS(
      "font-weight",
      "500",
    );
    await page.getByRole("button", { name: "Safety", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Sidebar", exact: true }).click();
    await expect(page.locator(".app")).toHaveClass(/compact/);
    await page.getByRole("button", { name: "Sidebar", exact: true }).click();
    await expect(page.locator(".app")).not.toHaveClass(/compact/);
    if (!(await page.locator(".more").evaluate((e) => e.hasAttribute("open"))))
      await page.locator(".more summary").click();
    for (let i = 0; i < 19; i++) {
      const button = page.locator("nav button").nth(i);
      await button.click();
      if (i === 7) {
        await page.getByRole("button", { name: "7-day history" }).click();
        await expect(page.getByText("16% | - | 1 GiB")).toBeVisible();
      }
      await expect(button).toHaveAttribute("aria-current", "page");
      await expect(page.locator("h1")).toHaveText(
        (await button.getAttribute("title"))!,
      );
    }
    await page.getByRole("button", { name: "scan options" }).click();
    await expect(page.getByRole("menuitem")).toHaveCount(2);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await page.keyboard.press("Meta+k");
    await page.getByRole("dialog").getByRole("textbox").fill("settings");
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("switch", { name: /Keep CPU/ }),
    ).toHaveAttribute("aria-checked", "false");
    await page.getByRole("combobox").first().selectOption("ru");
    await expect(page.locator("h1")).toHaveText("Настройки");
    if (!(await page.locator(".more").evaluate((e) => e.hasAttribute("open"))))
      await page.locator(".more summary").click();
    for (let i = 0; i < 19; i++) {
      await page.locator("nav button").nth(i).click();
      await expect(page.locator("h1")).toHaveText(
        (await page.locator("nav button").nth(i).getAttribute("title"))!,
      );
      await expect(page.locator("body")).not.toContainText(/[\u2013-\u2015]/u);
      expect(
        await page
          .locator(".content")
          .evaluate((e) => e.scrollWidth <= e.clientWidth + 2),
      ).toBeTruthy();
    }
  });
test("storage unavailable", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("choose folder")).toBeVisible();
});
test("imported configuration keeps unknown version and stages typed changes", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      value: {
        invoke: async (
          _cmd: string,
          {
            action,
          }: { action?: { kind: string; edits?: { value: string }[] } } = {},
        ) => {
          switch (action?.kind) {
            case "start":
              return { path: "/test", prefs: null, backups: [] };
            case "scan":
              return {
                cpu: "test",
                cores: "",
                threads: "",
                ram: "",
                os: "15",
                arch: "x86_64",
                stamp: 1,
                disks: [
                  {
                    id: "disk1",
                    parent: "",
                    format: "GUID",
                    bytes: 6000,
                    mounted: false,
                    uuid: "",
                    smart: "",
                    external: true,
                    free: null,
                    fs: "",
                  },
                  {
                    id: "disk1s1",
                    parent: "disk1",
                    format: "EFI",
                    bytes: 3000,
                    mounted: false,
                    uuid: "",
                    smart: "",
                    external: true,
                    free: 0,
                    fs: "",
                  },
                ],
                groups: {},
                nvram: { "opencore-version": "REL-108" },
              };
            case "folder":
              return {
                version: null,
                files: {
                  "OC/Kexts/Example.kext/Contents/Info.plist": "abc123",
                },
                issues: [],
                entries: [[["Misc", "Timeout"], "integer", "5"]],
                kexts: [],
                acpi: [],
              };
            case "preview": {
              const value = action.edits?.at(-1)?.value ?? "5";
              return {
                digest: "test-hash",
                changes: action.edits?.map((e) => ["5", e.value]) ?? [],
                entries: [[["Misc", "Timeout"], "integer", value]],
                containers: [],
                truncated: false,
              };
            }
            case "stage":
              return {
                id: "edited-" + action.edits?.[0].value,
                issues: [],
                validation: null,
              };
            case "backups":
              return ["123-abc"];
            default:
              return null;
          }
        },
      },
    });
  });
  await page.goto("/");
  await expect(page.getByText("REL-108")).toBeVisible();
  await page.getByRole("button", { name: "Open EFI", exact: true }).click();
  await page.locator(".tabs button").nth(2).click();
  await page.getByRole("searchbox").fill("Info.plist");
  await page.getByText("Info.plist", { exact: true }).click();
  await expect(page.getByText("abc123")).toBeVisible();
  await page.locator(".tabs button").nth(1).click();
  await page.getByRole("textbox").fill("7");
  await page.getByRole("textbox").blur();
  await page.getByRole("button", { name: "undo" }).click();
  await expect(page.getByRole("textbox")).toHaveValue("5");
  await page.getByRole("button", { name: "redo" }).click();
  await page.getByRole("button", { name: /Back up and stage/ }).click();
  await expect(page.getByText(/staging \| edited-7/)).toBeVisible();
  await page.locator("nav button").first().click();
  await expect(page.getByText("REL-108")).toHaveCount(0);
  if (!(await page.locator(".more").evaluate((e) => e.hasAttribute("open"))))
    await page.locator(".more summary").click();
  await page
    .locator("nav")
    .getByRole("button", { name: "Backups", exact: true })
    .click();
  await expect(page.getByText(/Free · 0 B/)).toHaveCount(0);
});
test("first launch, language, accessible preferences and reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      value: {
        invoke: async (
          _cmd: string,
          { action }: { action?: { kind: string } } = {},
        ) =>
          action?.kind === "start"
            ? { path: "/fixture", prefs: null, backups: [], fresh: true }
            : null,
      },
    });
  });
  await page.goto("/");
  const welcome = page.getByRole("dialog");
  await expect(welcome).toContainText("/fixture");
  await expect(page.locator(".app")).toHaveClass(/still/);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.locator(".app")).not.toHaveClass(/still/);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".app")).toHaveClass(/still/);
  await welcome.getByRole("combobox").selectOption("ru");
  await welcome.getByText("Пропустить").click();
  await page.locator("nav button").first().focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("nav button").nth(1)).toBeFocused();
  await page.locator("nav button").last().click();
  for (const name of [
    "Компактные строки",
    "Увеличенный текст",
    "Затемнение стекла",
  ]) {
    const toggle = page.getByRole("switch", { name });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
  }
  await expect(page.locator(".content")).toHaveCSS("font-size", "16px");
  await page.getByRole("switch", { name: "Прозрачность" }).click();
  await expect(page.locator(".app")).toHaveClass(/solid/);
  await page.getByRole("button", { name: "Справка", exact: true }).click();
  await page.getByText("Знакомство с evytools").click();
  await expect(welcome).toBeVisible();
});

test("offline updates and denied import keep the interface usable", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      value: {
        invoke: async (
          _cmd: string,
          { action }: { action?: { kind: string } } = {},
        ) => {
          switch (action?.kind) {
            case "start":
              return { path: "/fixture", prefs: null, backups: [] };
            case "updates":
              return { Lilu: null, VirtualSMC: null };
            case "folder":
              throw "path";
            default:
              return null;
          }
        },
      },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Open EFI", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Unsafe or invalid path");
  if (!(await page.locator(".more").evaluate((e) => e.hasAttribute("open"))))
    await page.locator(".more summary").click();
  await page.locator("nav button").nth(15).click();
  await page
    .getByRole("button", { name: "Check GitHub releases", exact: true })
    .click();
  await expect(page.locator("h1")).toHaveText("Updates");
  await expect(
    page.locator(".row").filter({ hasText: "VirtualSMC" }),
  ).toContainText("Not checked");
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("Overview");
});

test("nested plist changes, backup comparison and explicit export", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 620 });
  await page.addInitScript(() => {
    const ids = ["1700000001-first", "1700000000-second"];
    const view = (values: string[]) => ({
      entries: values.map((s, i) => [
        ["Kernel", "Add", String(i)],
        "string",
        s,
      ]),
      containers: [
        [[], "dictionary", "1"],
        [["Kernel"], "dictionary", "1"],
        [["Kernel", "Add"], "array", String(values.length)],
      ],
      truncated: false,
    });
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      value: {
        invoke: async (
          _cmd: string,
          {
            action,
          }: {
            action?: {
              kind: string;
              id?: string;
              edits?: { op: string; value: string }[];
            };
          } = {},
        ) => {
          switch (action?.kind) {
            case "start":
              return { path: "/fixture", prefs: null, backups: ids };
            case "folder":
              return {
                version: "1.0.7",
                files: { "OC/config.plist": "initial" },
                issues: [],
                kexts: [],
                acpi: [],
                ...view([]),
              };
            case "preview": {
              const values: string[] = [];
              for (const edit of action.edits ?? [])
                if (edit.op === "add") values.push(edit.value);
                else values.pop();
              return {
                ...view(values),
                digest: "digest",
                changes: action.edits?.map((e) => ["", e.value]),
              };
            }
            case "snapshot":
              return {
                id: action.id,
                stamp: 1700000000,
                version: "1.0.7",
                name: "Stable",
                reason: "manual",
                source: "source-id",
                comment: "Before edits",
                verified: true,
                files: { "OC/config.plist": "abc" },
                dirs: [],
              };
            case "compareBackups":
              return { "OC/config.plist": "~" };
            case "exportBackup":
              document.body.dataset.exported = action.id;
              return "copy.zip";
            case "restore":
              document.body.dataset.restored = action.id;
              return "restored";
            default:
              return null;
          }
        },
      },
    });
  });
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Open EFI").click();
  await page.locator(".tabs button").nth(1).click();
  await expect(button("Remove Kernel")).toBeDisabled();
  await button("Kernel").click();
  await page.locator(".plist-row").getByText("Add", { exact: true }).click();
  await page.locator(".crumbs button").last().click();
  await page.getByPlaceholder("Value", { exact: true }).fill("Example.kext");
  await button("Insert").click();
  await expect(page.getByRole("textbox")).toHaveValue("Example.kext");
  await button("Remove 0").click();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await button("Undo").click();
  await page.getByRole("searchbox").fill("example");
  await expect(
    page.getByLabel("Kernel | Add | 0", { exact: true }),
  ).toHaveValue("Example.kext");
  if (!(await page.locator(".more").evaluate((e) => e.hasAttribute("open"))))
    await page.locator(".more summary").click();
  await page
    .locator("nav")
    .getByRole("button", { name: "Backups", exact: true })
    .click();
  await button("Verify and inspect").first().click();
  await expect(page.getByText("Before edits")).toBeVisible();
  await button("Compare").click();
  await expect(page.getByText("Changed", { exact: true })).toBeVisible();
  await button("Restore copy").click();
  await button("Cancel").click();
  await expect(page.locator("body")).not.toHaveAttribute("data-restored");
  await button("Export ZIP").click();
  await expect(page.getByText(/private SMBIOS/)).toBeVisible();
  await expect(page.locator("body")).not.toHaveAttribute("data-exported");
  await button("Save ZIP").click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-exported",
    "1700000001-first",
  );
  await button("Restore copy").click();
  await button("Restore to staging").click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-restored",
    "1700000001-first",
  );
  expect(
    await page
      .locator(".content")
      .evaluate((e) => e.scrollWidth <= e.clientWidth + 2),
  ).toBeTruthy();
});

test("port changes, ACPI comparison and confirmed EFI assembly", async ({
  page,
}) => {
  await page.addInitScript(() => {
    let scans = 0,
      tables = 0;
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      value: {
        invoke: async (
          _cmd: string,
          {
            action,
          }: {
            action?: {
              kind: string;
              digest?: string;
              export?: boolean;
              labels?: Record<string, string>;
            };
          } = {},
        ) => {
          switch (action?.kind) {
            case "start":
              return { path: "/fixture", prefs: null, backups: [] };
            case "usbScan":
              return [
                {
                  location: "0x10000000",
                  number: 1,
                  hub: false,
                  connector: 3,
                  connected: scans++ > 0,
                  label: "",
                },
              ];
            case "usbMap":
              if (action.labels?.["0x10000000"] !== "Front") throw "failed";
              return action.export ? "usb.plist" : "";
            case "acpi":
              return {
                signature: "SSDT",
                bytes: 36,
                declared: 36,
                revision: 1,
                oem: "OEM",
                table: "Test",
                compiler: "TEST",
                sum: 0,
                valid: true,
                digest: String(++tables),
              };
            case "folder":
              return {
                version: null,
                files: { "OC/config.plist": "a" },
                issues: [],
                entries: [],
                kexts: [],
                acpi: [],
              };
            case "assemble":
              return [
                {
                  added: { "OC/OpenCore.efi": "abc" },
                  issues: [],
                  digest: "plan",
                  valid: true,
                  output: "OK",
                },
                action.digest === "plan" ? ["backup-id", "staged-id"] : null,
              ];
            case "backups":
              return ["backup-id"];
            case "history":
              return [];
            default:
              return null;
          }
        },
      },
    });
  });
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  if (!(await page.locator(".more").evaluate((e) => e.hasAttribute("open"))))
    await page.locator(".more summary").click();
  await page.locator("nav button").nth(11).click();
  await button("Scan ports").click();
  await page.getByLabel("0x10000000").fill("Front");
  await button("Rescan ports").click();
  await expect(page.locator(".detected")).toContainText("Connected");
  await expect(page.getByLabel("0x10000000")).toHaveValue("Front");
  await button("Save labels").click();
  await expect(page.getByText("Port labels saved")).toBeVisible();
  await button("Export plist").click();
  await expect(page.getByText(/usb.plist/)).toBeVisible();
  await page.locator("nav button").nth(5).click();
  await button("Open AML").click();
  await expect(page.getByText("OEM ID")).toBeVisible();
  await button("Open AML").click();
  await expect(page.getByText("Files differ")).toBeVisible();
  await button("Open EFI").first().click();
  await button("Preview build").click();
  await expect(page.getByText("+ OC/OpenCore.efi")).toBeVisible();
  await expect(page.getByText("staged-id")).toHaveCount(0);
  await button("Back up and build").click();
  await expect(page.getByText("staged-id", { exact: true })).toBeVisible();
});

test("search late boot events, compare, then clear memory", async ({
  page,
}) => {
  await page.addInitScript(() => {
    let index = 0;
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      value: {
        invoke: async (
          cmd: string,
          args: {
            action?: { kind: string };
            query?: string;
            index?: number;
          } = {},
        ) => {
          if (cmd === "log_page") {
            if (args.query === "timeout")
              return { count: 1, lines: [[10002, "usb", "USB timeout", true]] };
            if (args.index === 100)
              return {
                count: 10002,
                lines: [
                  [10001, "sleep", "sleep", false],
                  [10002, "usb", "USB timeout", true],
                ],
              };
            return { count: 10002, lines: [[1, "oc:", "OC: start", false]] };
          }
          switch (args.action?.kind) {
            case "start":
              return { path: "/fixture", prefs: null, backups: [] };
            case "history":
              return [];
            case "log":
              return {
                id: String(++index),
                report: {
                  total: 10002,
                  lines: [[1, "oc:", "OC: start", false]],
                  sleep: [[10001, "sleep"]],
                  repeats: { "usb | timeout": 1 },
                  difference:
                    index === 1
                      ? null
                      : [
                          [10002, "USB ready"],
                          [10002, "USB timeout"],
                        ],
                },
              };
            default:
              return null;
          }
        },
      },
    });
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await page.locator("nav button").nth(3).click();
  await button("Open log").click();
  await page.getByRole("spinbutton", { name: "Page" }).fill("101");
  await button("Go").click();
  await expect(page.locator(".timeline")).toContainText("USB timeout");
  await page.getByPlaceholder("Filter lines").fill("timeout");
  await button("Find").click();
  await expect(page.locator(".timeline button")).toHaveCount(1);
  await page.locator(".timeline button").click();
  await expect(page.locator(".log-hint")).toContainText("successful boot");
  await button("Compare another log").click();
  await expect(page.getByText(/10002 · USB ready/)).toBeVisible();
  await expect(page.getByRole("spinbutton", { name: "Page" })).toHaveValue("1");
  await button("Clear logs").click();
  await expect(button("Open log")).toBeVisible();
});
