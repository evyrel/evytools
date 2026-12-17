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
    await expect(page.getByText("system health")).toBeVisible();
    await expect(page.getByText("Metal 2", { exact: true })).toBeVisible();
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
    await page.getByRole("button", { name: "safety", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "sidebar", exact: true }).click();
    await expect(page.locator(".app")).toHaveClass(/compact/);
    await page.getByRole("button", { name: "sidebar", exact: true }).click();
    await expect(page.locator(".app")).not.toHaveClass(/compact/);
    for (let i = 0; i < 16; i++) {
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
    await expect(page.locator("h1")).toHaveText("настройки");
    for (let i = 0; i < 16; i++) {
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
  await page.getByRole("button", { name: "open efi", exact: true }).click();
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
  await page.getByRole("button", { name: /back up and stage/ }).click();
  await expect(page.getByText(/staging \/ edited-7/)).toBeVisible();
  await page.locator("nav button").first().click();
  await expect(page.getByText("REL-108")).toHaveCount(0);
  await page.locator("nav button").nth(9).click();
  await expect(page.getByText(/free · 0 B/)).toHaveCount(0);
});
