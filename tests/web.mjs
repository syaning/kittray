import { chromium, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  root,
  read,
  locales,
  catalog,
  translator,
  appUrl,
} from "./i18n-support.mjs";
const origin = new URL(process.env.APP_TEST_URL || "http://127.0.0.1:4173")
  .origin;
const targets = process.env.APP_TEST_LOCALE
  ? [process.env.APP_TEST_LOCALE]
  : Object.keys(locales);
const vectors = read("tests/vectors.json");
mkdirSync(resolve(root, "artifacts/screenshots"), { recursive: true });
const browser = await chromium.launch(
  process.env.PLAYWRIGHT_BROWSER_CHANNEL === "chromium"
    ? {}
    : { channel: "chrome" },
);
const reports = [];
try {
  for (const locale of targets) {
    const t = translator(locale);
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      acceptDownloads: true,
      locale: "zh-CN",
    });
    const page = await context.newPage();
    const settingsButton = page.locator('button[aria-controls="app-settings"]');
    const settings = page.locator("#app-settings");
    async function openSettings() {
      if (!(await settings.isVisible())) await settingsButton.click();
      await expect(settings).toBeVisible();
    }
    async function closeSettings() {
      await settings.locator(".settings-header button").click();
      await expect(settings).not.toBeVisible();
      await expect(settingsButton).toBeFocused();
    }
    async function setLanguage(value) {
      await openSettings();
      await settings.locator("select").selectOption(value);
      await closeSettings();
    }
    const errors = [],
      external = [];
    const shot = (name) =>
      resolve(root, `artifacts/screenshots/web-${locale}-${name}.png`);
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => {
      const url = request.url();
      if (
        !url.startsWith(origin + "/") &&
        !url.startsWith("data:") &&
        !url.startsWith("blob:")
      )
        external.push(url);
    });
    // A Chinese browser must still see English on a fresh install.
    await page.goto(`${origin}/sw.js`);
    await page.evaluate(() =>
      caches.open("toolkits-rename-test").then(() => {}),
    );
    await page.goto(origin);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await openSettings();
    await expect(settings.locator("select")).toHaveValue("en");
    await expect(
      settings.getByRole("radio", {
        name: translator("en")("app.settingsDark"),
        exact: true,
      }),
    ).toBeChecked();
    await closeSettings();
    await page.goto(appUrl(origin, locale));
    await expect(page.locator("html")).toHaveAttribute(
      "lang",
      locales[locale].htmlLang,
    );
    await expect(page).toHaveTitle(t("app.title"));
    await expect(page.locator(".tool-card")).toHaveCount(catalog.tools.length);
    await page.screenshot({ path: shot("home") });
    if (locale === "en") {
      const results = await page.evaluate(async (vectors) => {
        const wasm = await import("/wasm/kittray_wasm.js");
        await wasm.default();
        const fixture = JSON.parse(
          wasm.execute(
            JSON.stringify({
              tool: "qr",
              op: "text",
              input: "Hello from kittray",
              options: { format: "png", scale: 16 },
            }),
          ),
        ).output.binary;
        const failures = [];
        for (const test of vectors) {
          const request = { ...test.request };
          if (
            [
              "qr-read",
              "image-resize",
              "image-convert",
              "image-compress",
              "image-icon",
            ].includes(request.tool)
          )
            request.bytes = fixture;
          const response = JSON.parse(wasm.execute(JSON.stringify(request)));
          if (
            response.ok !== test.ok ||
            (test.text !== undefined && response.output.text !== test.text) ||
            (test.contains !== undefined &&
              !response.output.text.includes(test.contains))
          )
            failures.push({ name: test.name, response });
        }
        const session = new wasm.HashSession("sha256");
        session.update(new TextEncoder().encode("hel"));
        session.update(new TextEncoder().encode("lo"));
        const streamed = JSON.parse(session.finish("hex", "")).text;
        session.free();
        return { failures, streamed };
      }, vectors);
      expect(results.failures).toEqual([]);
      expect(results.streamed).toBe(
        "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
      );
      console.log(`WASM: ${vectors.length} semantic vectors passed`);
    }
    // Switching languages preserves the tool, operation, input, parameters, and favorites.
    await page.goto(appUrl(origin, locale, "json"));
    await page
      .getByLabel(t("app.inputContent"))
      .fill('{"keep":"你好 & English"}');
    await page.getByLabel(t("tool.json.option.indent")).selectOption("4");
    const favorites = await page.evaluate(() =>
      localStorage.getItem("favorites"),
    );
    const other = Object.keys(locales).find((id) => id !== locale);
    await setLanguage(other);
    const ot = translator(other);
    await expect(
      page.getByRole("heading", { name: ot("tool.json.name"), exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel(ot("app.inputContent"))).toHaveValue(
      '{"keep":"你好 & English"}',
    );
    await expect(page.getByLabel(ot("tool.json.option.indent"))).toHaveValue(
      "4",
    );
    expect(new URL(page.url()).hash).toBe("#/tools/json");
    expect(await page.evaluate(() => localStorage.getItem("favorites"))).toBe(
      favorites,
    );
    await page
      .getByRole("button", { name: ot("app.run"), exact: true })
      .click();
    await expect(page.getByLabel(ot("app.outputContent"))).toHaveValue(
      /你好 & English/,
    );
    await page.reload();
    await openSettings();
    await expect(settings.locator("select")).toHaveValue(other);
    await closeSettings();
    await page.goto(`${origin}/#/tools/json`);
    await openSettings();
    await expect(settings.locator("select")).toHaveValue(other);
    await closeSettings();
    await setLanguage(locale);
    let operations = 0;
    for (const tool of catalog.tools) {
      await page.goto(appUrl(origin, locale, tool.id));
      await expect(
        page.getByRole("heading", {
          name: t(`tool.${tool.id}.name`),
          exact: true,
        }),
      ).toBeVisible();
      for (const operation of tool.operations) {
        await page
          .getByRole("tab", {
            name: t(`tool.${tool.id}.operation.${operation.id}`),
            exact: true,
          })
          .click();
        await page
          .getByRole("button", { name: t("app.example"), exact: true })
          .click();
        if (tool.inputKind === "image")
          await expect(
            page.locator(
              ["image-convert", "image-compress", "image-icon"].includes(
                tool.id,
              )
                ? ".image-file-name"
                : ".drop-zone strong",
            ),
          ).toContainText(".png");
        if (tool.inputKind === "pdf")
          await expect(page.locator(".pdf-file-name").first()).toContainText(
            /\.(pdf|png)/,
          );
        if (tool.id === "lines" && operation.id === "split")
          await page
            .getByLabel(t("app.inputContent"))
            .fill("apple, banana, orange");
        await page
          .getByRole("button", {
            name: t(tool.inputKind === "none" ? "app.generate" : "app.run"),
            exact: true,
          })
          .click();
        await expect(page.locator(".success-text")).toBeVisible({
          timeout: 20000,
        });
        await expect(page.getByRole("alert")).toHaveCount(0);
        operations++;
      }
    }
    await page.goto(appUrl(origin, locale, "json"));
    await page
      .getByRole("tab", { name: t("tool.json.operation.format"), exact: true })
      .click();
    await page
      .getByRole("button", { name: t("app.example"), exact: true })
      .click();
    await page.getByRole("button", { name: t("app.run"), exact: true }).click();
    await expect(page.getByLabel(t("app.outputContent"))).toHaveValue(
      /9007199254740993/,
    );
    const downloadEvent = page.waitForEvent("download");
    await page
      .getByRole("button", { name: t("app.export"), exact: true })
      .click();
    await (
      await downloadEvent
    ).saveAs(resolve(root, `artifacts/screenshots/exported-${locale}.json`));
    await page.screenshot({ path: shot("json") });
    await page
      .getByRole("tab", { name: t("tool.json.operation.tree"), exact: true })
      .click();
    await page.getByRole("button", { name: t("app.run"), exact: true }).click();
    await expect(
      page.frameLocator("iframe").locator("details").first(),
    ).toBeVisible();
    await page.goto(appUrl(origin, locale, "qr"));
    await page
      .getByRole("button", { name: t("app.example"), exact: true })
      .click();
    await page.getByRole("button", { name: t("app.run"), exact: true }).click();
    await expect(page.getByAltText(t("app.generatedResult"))).toBeVisible();
    await page.screenshot({ path: shot("qr") });
    await page.goto(appUrl(origin, locale, "calculator"));
    await page.getByLabel(t("app.inputContent")).fill("1/0");
    await page.getByRole("button", { name: t("app.run"), exact: true }).click();
    await expect(page.getByRole("alert")).toContainText(
      read(`shared/i18n/locales/${locale}/core.json`)[
        "core.division_by_zero_or_value_out_of_range"
      ],
    );
    await setLanguage(other);
    await expect(page.getByRole("alert")).toContainText(
      read(`shared/i18n/locales/${other}/core.json`)[
        "core.division_by_zero_or_value_out_of_range"
      ],
    );
    await expect(page.getByLabel(ot("app.inputContent"))).toHaveValue("1/0");
    await setLanguage(locale);
    await page.goto(appUrl(origin, locale));
    await page.getByLabel(t("app.filterTools")).fill("sha256");
    await expect(page.locator(".tool-card")).toHaveCount(2);
    await page.getByLabel(t("app.filterTools")).fill("");
    // Preferences update in place without rerunning the active tool.
    await page.goto(appUrl(origin, locale, "json"));
    await page
      .getByLabel(t("app.inputContent"))
      .fill('{"keep":9007199254740993}');
    await page.getByRole("button", { name: t("app.run"), exact: true }).click();
    await expect(page.locator(".success-text")).toBeVisible();
    const output = await page.getByLabel(t("app.outputContent")).inputValue();
    await openSettings();
    await expect(settings).toHaveAccessibleName(t("app.settings"));
    await settings
      .getByRole("radio", { name: t("app.settingsLight"), exact: true })
      .check();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.keyboard.press("Control+Enter");
    await expect(page.getByLabel(t("app.outputContent"))).toHaveValue(output);
    for (let n = 0; n < 6; n++) {
      await page.keyboard.press("Tab");
      expect(
        await page.evaluate(
          () =>
            document.activeElement === document.body ||
            document.activeElement?.closest("dialog")?.id === "app-settings",
        ),
      ).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(settings).not.toBeVisible();
    await expect(settingsButton).toBeFocused();
    await expect(page.getByLabel(t("app.inputContent"))).toHaveValue(
      '{"keep":9007199254740993}',
    );
    await expect(page.getByLabel(t("app.outputContent"))).toHaveValue(output);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await settingsButton.focus();
    await page.keyboard.press("Control+,");
    await expect(settings).toBeVisible();
    await expect(
      settings.getByRole("radio", {
        name: t("app.settingsLight"),
        exact: true,
      }),
    ).toBeChecked();
    await closeSettings();
    await page.goto(appUrl(origin, locale));
    await page
      .getByRole("navigation")
      .getByRole("button", { name: new RegExp(t("app.favorites")) })
      .click();
    await expect(page.locator(".tool-card")).toHaveCount(
      JSON.parse(favorites).length,
    );
    await page
      .getByRole("navigation")
      .getByRole("button", { name: new RegExp(t("app.allTools")) })
      .click();
    await expect(page.locator(".tool-card")).toHaveCount(catalog.tools.length);
    for (const width of [390, 360]) {
      await page.setViewportSize({ width, height: 844 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await expect(settingsButton).toBeVisible();
      await page
        .locator(".category-chips")
        .getByRole("button", { name: t("app.favorites"), exact: true })
        .click();
      await expect(page.locator(".tool-card")).toHaveCount(
        JSON.parse(favorites).length,
      );
      await page
        .locator(".category-chips")
        .getByRole("button", { name: t("app.all"), exact: true })
        .click();
      await expect(page.locator(".tool-card")).toHaveCount(
        catalog.tools.length,
      );
      await openSettings();
      await expect(
        settings.getByRole("radio", {
          name: t("app.settingsLight"),
          exact: true,
        }),
      ).toBeChecked();
      await settings
        .getByRole("radio", { name: t("app.settingsDark"), exact: true })
        .check();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await page.screenshot({ path: shot(`settings-mobile-${width}`) });
      await settings
        .getByRole("radio", { name: t("app.settingsLight"), exact: true })
        .check();
      const rect = await settings.boundingBox();
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.x + rect.width).toBeLessThanOrEqual(width);
      await closeSettings();
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: shot("mobile") });
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      const registrations = await navigator.serviceWorker.getRegistrations();
      if (!registrations.length) throw Error("No offline worker");
      const home = await caches.match(
        new URL("./", registrations[0].scope).href,
      );
      if (!home || home.redirected)
        throw Error("Offline home must cache a direct directory response");
      const names = await caches.keys();
      if (names.some((name) => name.startsWith("toolkits-")))
        throw Error("Legacy cache remains");
      if (!names.some((name) => name.startsWith("kittray-")))
        throw Error("Missing application cache");
    });
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator(".tool-card")).toHaveCount(catalog.tools.length);
    await setLanguage(other);
    await openSettings();
    await settings
      .getByRole("radio", { name: ot("app.settingsDark"), exact: true })
      .check();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await closeSettings();
    await expect(page.locator("html")).toHaveAttribute(
      "lang",
      locales[other].htmlLang,
    );
    await page.goto(appUrl(origin, other, "calculator"));
    await page.getByLabel(ot("app.inputContent")).fill("0.1+0.2");
    await page
      .getByRole("button", { name: ot("app.run"), exact: true })
      .click();
    await expect(page.getByLabel(ot("app.outputContent"))).toHaveValue("0.3");
    await context.setOffline(false);
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
    reports.push({
      locale,
      passed: true,
      uiTools: catalog.tools.length,
      uiOperations: operations,
      languageSwitch: true,
      persistedPreference: true,
      retainedInput: true,
      offline: true,
      mobile: true,
      download: true,
      settings: true,
      themePersistence: true,
      focusRestoration: true,
      favoritesFilter: true,
    });
    console.log(
      `${locale}: ${operations} UI operations, language switching, retained input, exports, mobile and offline checks passed.`,
    );
    await context.close();
  }
  writeFileSync(
    resolve(root, "artifacts/web-test-report.json"),
    JSON.stringify(
      {
        project: "kittray",
        origin,
        passed: true,
        vectors: vectors.length,
        uiTools: catalog.tools.length,
        uiOperations: catalog.tools.reduce(
          (n, t) => n + t.operations.length,
          0,
        ),
        locales: reports,
        offline: true,
        mobile: true,
        externalRequests: [],
        pageErrors: [],
      },
      null,
      2,
    ) + "\n",
  );
} finally {
  await browser.close();
}
