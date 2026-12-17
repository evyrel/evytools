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
    await expect(page.getByText("System health")).toBeVisible();
    await expect(page.getByText("Metal 2", { exact: true })).toBeVisible();
    await expect(page.getByText("Diagnostics incomplete")).toBeVisible();
    await expect(page.locator(".gauge strong")).toHaveText("2");
    await expect(page.locator(".actions button").first()).toHaveText(
      "Open EFI",
    );
    await expect(page.locator(".actions button").first()).toHaveCSS(
      "text-transform",
      "none",
    );
    await expect(page.locator("nav button")).toHaveCount(19);
    await expect(page.locator("h1")).toHaveCSS("font-size", "32px");
    await expect(page.locator("h1")).toHaveCSS("font-weight", "700");
    await expect(page.locator(".gauge strong")).toHaveCSS("font-size", "52px");
    await expect(page.locator(".gauge strong")).toHaveCSS(
      "font-variant-numeric",
      "tabular-nums",
    );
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
    for (let i = 0; i < 19; i++) {
      const button = page.locator("nav button").nth(i);
      await button.click();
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
    await page.getByRole("combobox").first().selectOption("ru");
    await expect(page.locator("h1")).toHaveText("Настройки");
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
  await page.locator("nav button").nth(12).click();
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
  await page
    .getByRole("button", { name: "Check releases", exact: true })
    .click();
  await expect(page.locator("h1")).toHaveText("Updates");
  await expect(
    page.locator(".row").filter({ hasText: "VirtualSMC" }),
  ).toContainText("Not checked");
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("Overview");
});
