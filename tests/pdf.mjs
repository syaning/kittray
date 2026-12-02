import { chromium, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import { root, read, locales, translator, appUrl } from "./i18n-support.mjs";
const origin = process.env.APP_TEST_URL || "http://127.0.0.1:4173";
const fixtures = read("shared/fixtures/pdf.json"),
  images = read("tests/fixtures/images.json");
const file = (bytes, name = "document.pdf") => ({
  name,
  mimeType: name.endsWith(".pdf") ? "application/pdf" : "image/png",
  buffer: Buffer.from(bytes, "base64"),
});
const inspect = (mode, path, password) =>
  JSON.parse(
    execFileSync(
      process.env.PDF_TEST_PYTHON || "python3",
      [
        resolve(root, "tests/pdf-output.py"),
        mode,
        path,
        ...(password ? [password] : []),
      ],
      { encoding: "utf8" },
    ),
  );
mkdirSync(resolve(root, "artifacts/pdf"), { recursive: true });
mkdirSync(resolve(root, "artifacts/screenshots"), { recursive: true });
const browser = await chromium.launch(
  process.env.PLAYWRIGHT_BROWSER_CHANNEL === "chromium"
    ? {}
    : { channel: "chrome" },
);
const reports = [];
try {
  for (const locale of Object.keys(locales)) {
    const t = translator(locale),
      context = await browser.newContext({
        viewport: { width: 1440, height: 1000 },
        acceptDownloads: true,
      }),
      page = await context.newPage();
    const errors = [],
      external = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (
        !r.url().startsWith(new URL(origin).origin + "/") &&
        !/^(blob:|data:)/.test(r.url())
      )
        external.push(r.url());
    });
    const input = page.getByTestId("pdf-files");
    const run = async () => {
      await page
        .getByRole("button", { name: t("app.run"), exact: true })
        .click();
      await expect(page.locator(".pdf-actions .success-text")).toBeVisible({
        timeout: 30000,
      });
    };
    const operation = async (tool, op) => {
      await page.goto(appUrl(origin, locale, tool));
      if (op)
        await page
          .getByRole("tab", {
            name: t(`tool.${tool}.operation.${op}`),
            exact: true,
          })
          .click();
    };
    const download = async (name) => {
      const event = page.waitForEvent("download");
      await page
        .getByRole("button", { name: t("app.export"), exact: true })
        .click();
      const path = resolve(root, `artifacts/pdf/${locale}-${name}`);
      await (await event).saveAs(path);
      return path;
    };
    await operation("pdf-pages", "merge");
    const prepared = await page.evaluate(async ({ document }) => {
      const w = await import("/wasm/kittray_wasm.js");
      await w.default();
      return JSON.parse(
        w.execute(
          JSON.stringify({
            tool: "pdf-pages",
            op: "reverse",
            bytes: document,
            options: {},
          }),
        ),
      ).output.binary;
    }, fixtures);
    await input.setInputFiles([
      file(fixtures.document, "你好.pdf"),
      file(prepared, "reversed.pdf"),
    ]);
    await page
      .getByRole("button", {
        name: t("app.pdfMoveUp", { name: "reversed.pdf" }),
        exact: true,
      })
      .click();
    await run();
    const merged = await download("merged.pdf"),
      m = inspect("pdf", merged);
    expect(m.pages).toBe(4);
    expect(m.text[0]).toContain("Second page");
    expect(m.text[2]).toContain("First page");
    await page
      .getByRole("button", { name: t("app.pdfPreviewResult"), exact: true })
      .click();
    await expect(page.locator(".pdf-preview img")).toBeVisible();
    await page.screenshot({
      path: resolve(root, `artifacts/screenshots/web-${locale}-pdf.png`),
    });
    await operation("pdf-pages", "split");
    await input.setInputFiles(file(fixtures.document));
    await run();
    const split = inspect("zip", await download("split.zip"));
    expect(split.names).toEqual([
      "part-001.pdf",
      "part-002.pdf",
      "report.json",
    ]);
    expect(split.pdf["part-002.pdf"].text[0]).toContain("Second page");
    await operation("pdf-pages", "rotate");
    await input.setInputFiles(file(fixtures.document));
    await page.getByLabel(t("tool.pdf-pages.option.pages")).fill("2");
    await run();
    expect(inspect("pdf", await download("rotated.pdf")).rotation).toEqual([
      0, 90,
    ]);
    await page.getByLabel(t("tool.pdf-pages.option.pages")).fill("999");
    await page.getByRole("button", { name: t("app.run"), exact: true }).click();
    await expect(page.getByRole("alert")).toContainText(
      read(`shared/i18n/locales/${locale}/core.json`)["core.pdf_9"],
    );
    await operation("pdf-images", "to-images");
    await input.setInputFiles(file(fixtures.document));
    await run();
    const rendered = inspect("zip", await download("pages.zip"));
    expect(rendered.png["page-0001.png"]).toEqual([320, 266]);
    expect(rendered.report.pages[0].height).toBe(
      rendered.png["page-0001.png"][1],
    );
    await page.getByLabel(t("tool.pdf-images.option.pages")).fill("1");
    await page.getByLabel(t("tool.pdf-images.option.dpi")).fill("72");
    await run();
    const pixel = await page
      .locator(".pdf-preview img")
      .evaluate(async (img) => {
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const c = canvas.getContext("2d");
        c.drawImage(img, 0, 0);
        return Array.from(c.getImageData(30, 150, 1, 1).data);
      });
    expect(pixel).toEqual([255, 0, 0, 255]);
    await operation("pdf-images", "to-pdf");
    await expect(page.getByTestId("pdf-workbench")).toHaveAttribute(
      "data-input-kind",
      "image",
    );
    await expect(page.locator(".pdf-file-name")).toHaveCount(0);
    await input.setInputFiles([
      file(images.transparentPng, "first.png"),
      file(images.transparentPng, "second.png"),
    ]);
    await run();
    expect(inspect("pdf", await download("images.pdf")).pages).toBe(2);
    await operation("pdf-metadata", "edit");
    await input.setInputFiles(file(fixtures.document));
    await page
      .getByLabel(t("tool.pdf-metadata.option.title"))
      .fill("中文报告 👋");
    await run();
    expect(inspect("pdf", await download("metadata.pdf")).title).toBe(
      "中文报告 👋",
    );
    await operation("pdf-text", "extract");
    await input.setInputFiles(file(fixtures.document));
    await page.getByLabel(t("tool.pdf-text.option.pages")).fill("2");
    await run();
    await expect(page.getByLabel(t("app.outputContent"))).toHaveValue(
      /Second page/,
    );
    const password = "kittray-browser-secret-2026";
    await operation("pdf-security", "encrypt");
    await input.setInputFiles(file(fixtures.document));
    await page
      .getByLabel(t("tool.pdf-security.option.newPassword"))
      .fill(password);
    await run();
    const encrypted = await download("protected.pdf");
    expect(inspect("pdf", encrypted).encrypted).toBe(true);
    expect(inspect("pdf", encrypted, password).pages).toBe(2);
    await page.locator('button[aria-controls="app-settings"]').click();
    const other = Object.keys(locales).find((id) => id !== locale);
    await page.locator("#settings-locale").selectOption(other);
    await page.locator(".settings-header button").click();
    await expect(
      page.getByLabel(
        translator(other)("tool.pdf-security.option.newPassword"),
      ),
    ).toHaveValue(password);
    await expect(page.locator(".pdf-actions .success-text")).toBeVisible();
    await page.locator('button[aria-controls="app-settings"]').click();
    await page.locator("#settings-locale").selectOption(locale);
    await page.locator(".settings-header button").click();
    expect(
      await page.evaluate(
        () => JSON.stringify(localStorage) + JSON.stringify(sessionStorage),
      ),
    ).not.toContain(password);
    await page
      .getByRole("tab", {
        name: t("tool.pdf-security.operation.decrypt"),
        exact: true,
      })
      .click();
    await page
      .getByRole("button", { name: t("app.clear"), exact: true })
      .click();
    await input.setInputFiles(encrypted);
    await page
      .getByLabel(t("tool.pdf-security.option.password"))
      .fill(password);
    await run();
    const decrypted = inspect("pdf", await download("decrypted.pdf"));
    expect(decrypted.encrypted).toBe(false);
    expect(decrypted.text[0]).toContain("First page");
    await operation("pdf-images", "to-images");
    const big = await page.evaluate(async ({ document }) => {
      const w = await import("/wasm/kittray_wasm.js");
      await w.default();
      return JSON.parse(
        w.execute(
          JSON.stringify({
            tool: "pdf-pages",
            op: "merge",
            options: {
              files: Array.from({ length: 50 }, () => ({ bytes: document })),
            },
          }),
        ),
      ).output.binary;
    }, fixtures);
    await input.setInputFiles(file(big, "large.pdf"));
    await page.getByLabel(t("tool.pdf-images.option.dpi")).fill("300");
    await page.getByRole("button", { name: t("app.run"), exact: true }).click();
    await page
      .getByRole("button", { name: t("app.cancel"), exact: true })
      .click();
    await expect(page.getByRole("alert")).toContainText(t("app.pdfCancel"));
    await expect(
      page.getByRole("button", { name: t("app.run"), exact: true }),
    ).toBeEnabled();
    await operation("pdf-info", "inspect");
    await input.setInputFiles(file(fixtures.document));
    await run();
    await page
      .getByRole("button", { name: t("app.pdfPreview"), exact: true })
      .click();
    await expect(page.locator(".pdf-preview img")).toBeVisible();
    for (const width of [390, 360]) {
      await page.setViewportSize({ width, height: 844 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: resolve(
          root,
          `artifacts/screenshots/web-${locale}-pdf-mobile-${width}.png`,
        ),
        fullPage: true,
      });
    }
    await page.evaluate(() => navigator.serviceWorker.ready);
    await context.setOffline(true);
    await page.reload();
    await input.setInputFiles(file(fixtures.document));
    await run();
    await expect(page.getByLabel(t("app.outputContent"))).toHaveValue(
      /"pages": 2/,
    );
    await context.setOffline(false);
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
    reports.push({
      locale,
      passed: true,
      independentPdfReader: true,
      pages: true,
      previews: true,
      images: true,
      text: true,
      metadataUnicode: true,
      encryption: true,
      passwordStorage: true,
      cancellation: true,
      mobile: true,
      offline: true,
    });
    console.log(
      `${locale}: PDF operations, independent reader, pixels, previews, passwords, cancellation, mobile and offline passed.`,
    );
    await context.close();
  }
  writeFileSync(
    resolve(root, "artifacts/pdf-test-report.json"),
    JSON.stringify({ passed: true, origin, locales: reports }, null, 2) + "\n",
  );
} finally {
  await browser.close();
}
