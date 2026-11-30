import { chromium, expect } from "@playwright/test";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { root, read, locales, translator, appUrl } from "./i18n-support.mjs";
const origin = process.env.APP_TEST_URL || "http://127.0.0.1:4173";
const fixtures = read("tests/fixtures/images.json");
const file = (key, name) => ({
  name,
  mimeType: name.endsWith(".gif") ? "image/gif" : "image/png",
  buffer: Buffer.from(fixtures[key], "base64"),
});
const browser = await chromium.launch(
  process.env.PLAYWRIGHT_BROWSER_CHANNEL === "chromium"
    ? {}
    : { channel: "chrome" },
);
const reports = [];
mkdirSync(resolve(root, "artifacts/screenshots"), { recursive: true });
function inspectZip(path) {
  return JSON.parse(
    execFileSync(
      "python3",
      [
        "-c",
        `import json,zipfile,sys,struct
with zipfile.ZipFile(sys.argv[1]) as z:
 assert z.testzip() is None
 data={"names":z.namelist(),"report":json.loads(z.read("report.json")),"dimensions":{n:struct.unpack(">II",z.read(n)[16:24]) for n in z.namelist() if n.endswith(".png")}}
 print(json.dumps(data))`,
        path,
      ],
      { encoding: "utf8" },
    ),
  );
}
try {
  for (const locale of Object.keys(locales)) {
    const t = translator(locale),
      context = await browser.newContext({
        viewport: { width: 1440, height: 1000 },
        acceptDownloads: true,
      });
    const page = await context.newPage(),
      errors = [],
      external = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (
        !r.url().startsWith(new URL(origin).origin) &&
        !r.url().startsWith("blob:") &&
        !r.url().startsWith("data:")
      )
        external.push(r.url());
    });
    const input = page.getByTestId("image-files"),
      done = page.locator(".status-done"),
      failed = page.locator(".status-error");
    const run = () =>
      page.getByRole("button", { name: t("app.run"), exact: true }).click();
    const clear = () =>
      page.getByRole("button", { name: t("app.clear"), exact: true }).click();
    const download = async (name, action) => {
      const event = page.waitForEvent("download");
      await action();
      const path = resolve(root, `artifacts/screenshots/${locale}-${name}`);
      await (await event).saveAs(path);
      return path;
    };
    await page.goto(appUrl(origin, locale, "image-convert"));
    await input.setInputFiles([
      file("transparentPng", "你好.png"),
      file("transparentPng", "你好.png"),
      file("orientedJpeg", "portrait.jpg"),
      file("animatedGif", "animation.gif"),
      {
        name: "broken.png",
        mimeType: "image/png",
        buffer: Buffer.from("invalid image"),
      },
    ]);
    await run();
    await expect(done).toHaveCount(3);
    await expect(failed).toHaveCount(2);
    const path = await download("image-batch.zip", () =>
      page
        .getByRole("button", { name: t("app.imageDownloadZip"), exact: true })
        .click(),
    );
    const zip = inspectZip(path);
    expect(zip.names).toContain("你好-converted.png");
    expect(zip.names).toContain("你好-converted-2.png");
    expect(zip.dimensions["portrait-converted.png"]).toEqual([12, 24]);
    expect(zip.report.failed).toBe(2);
    expect(zip.report.succeeded).toBe(3);
    await page
      .locator(".image-file")
      .filter({ hasText: "animation.gif" })
      .locator(".image-file-select")
      .click();
    await expect(page.getByRole("alert")).toContainText(
      read(`shared/i18n/locales/${locale}/core.json`)["core.image_5"],
    );
    await page.locator(".image-advanced summary").click();
    await page
      .getByLabel(t("tool.image-convert.option.animation"))
      .selectOption("first");
    await clear();
    await input.setInputFiles(file("animatedGif", "animation.gif"));
    await run();
    await expect(done).toHaveCount(1);
    await expect(
      page.locator(".image-warning").filter({
        hasText: read(`shared/i18n/locales/${locale}/core.json`)[
          "core.image_17"
        ],
      }),
    ).toHaveCount(1);
    const pixel = await page
      .getByAltText(t("app.generatedResult"), { exact: true })
      .evaluate(async (image) => {
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const c = canvas.getContext("2d");
        c.drawImage(image, 0, 0);
        return Array.from(c.getImageData(0, 0, 1, 1).data);
      });
    expect(pixel).toEqual([255, 0, 0, 255]);
    await clear();
    await input.setInputFiles(file("displayP3Png", "p3.png"));
    await run();
    await expect(done).toHaveCount(1);
    const p3 = inspectZip(
      await download("p3.zip", () =>
        page
          .getByRole("button", { name: t("app.imageDownloadZip"), exact: true })
          .click(),
      ),
    );
    expect(p3.report.files[0].data.colorConverted).toBe(true);
    await clear();
    await input.setInputFiles(file("transparentPng", "alpha.png"));
    await page
      .getByLabel(t("tool.image-convert.option.format"))
      .selectOption("jpeg");
    await expect(
      page.getByLabel(t("tool.image-convert.option.compression")),
    ).toHaveCount(0);
    await page.getByLabel(t("tool.image-convert.option.quality")).fill("100");
    await page
      .getByLabel(t("tool.image-convert.option.background"))
      .fill("#123456");
    await run();
    await expect(done).toHaveCount(1);
    const background = await page
      .getByAltText(t("app.generatedResult"), { exact: true })
      .evaluate(async (image) => {
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const c = canvas.getContext("2d");
        c.drawImage(image, 0, 0);
        return Array.from(c.getImageData(0, 6, 1, 1).data);
      });
    for (let i = 0; i < 3; i++)
      expect(Math.abs(background[i] - [18, 52, 86][i])).toBeLessThan(10);
    const other = Object.keys(locales).find((id) => id !== locale);
    await page.locator('button[aria-controls="app-settings"]').click();
    await page.locator("#settings-locale").selectOption(other);
    await page.locator(".settings-header button").click();
    await expect(done).toHaveCount(1);
    await expect(input).toBeAttached();
    await expect(
      page.getByLabel(
        translator(other)("tool.image-convert.option.background"),
      ),
    ).toHaveValue("#123456");
    await page.locator('button[aria-controls="app-settings"]').click();
    await page.locator("#settings-locale").selectOption(locale);
    await page.locator(".settings-header button").click();
    await page.screenshot({
      path: resolve(root, `artifacts/screenshots/web-${locale}-images.png`),
    });
    await page.goto(appUrl(origin, locale, "image-icon"));
    await input.setInputFiles(file("transparentPng", "logo.png"));
    await page.getByLabel(t("tool.image-icon.option.sizes")).fill("16,32,256");
    await run();
    await expect(done).toHaveCount(1);
    const ico = readFileSync(
      await download("logo.ico", () =>
        page
          .getByRole("button", { name: t("app.export"), exact: true })
          .click(),
      ),
    );
    expect(ico.readUInt16LE(4)).toBe(3);
    expect([ico[6], ico[22], ico[38]]).toEqual([16, 32, 0]);
    await page.goto(appUrl(origin, locale, "image-convert"));
    await input.setInputFiles(
      Array.from({ length: 100 }, (_, i) =>
        file("displayP3Png", `photo-${i}.png`),
      ),
    );
    await run();
    await page
      .getByRole("button", { name: t("app.cancel"), exact: true })
      .click();
    await expect(page.locator(".status-running")).toHaveCount(0);
    expect(await page.locator(".status-canceled").count()).toBeGreaterThan(0);
    await clear();
    await input.setInputFiles(file("transparentPng", "mobile.png"));
    await run();
    await expect(done).toHaveCount(1);
    for (const width of [390, 360]) {
      await page.setViewportSize({ width, height: 844 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await expect(
        page.getByRole("button", { name: t("app.export"), exact: true }),
      ).toBeVisible();
      await page.screenshot({
        path: resolve(
          root,
          `artifacts/screenshots/web-${locale}-images-mobile-${width}.png`,
        ),
        fullPage: true,
      });
    }
    await page.evaluate(() => navigator.serviceWorker.ready);
    await context.setOffline(true);
    await page.reload();
    await input.setInputFiles(file("transparentPng", "offline.png"));
    await run();
    await expect(done).toHaveCount(1);
    await context.setOffline(false);
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
    reports.push({
      locale,
      passed: true,
      batch: true,
      partialFailure: true,
      unicodeAndDuplicates: true,
      orientation: true,
      transparency: true,
      animation: true,
      colorProfiles: true,
      ico: true,
      settingsRetention: true,
      cancellation: true,
      mobile: true,
      offline: true,
    });
    console.log(
      `${locale}: image batches, pixels, orientation, ICC, animation, ICO, ZIPs, cancellation, mobile and offline passed.`,
    );
    await context.close();
  }
  writeFileSync(
    resolve(root, "artifacts/images-test-report.json"),
    JSON.stringify({ passed: true, origin, locales: reports }, null, 2) + "\n",
  );
} finally {
  await browser.close();
}
