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
  sitePath,
} from "./i18n-support.mjs";
const origin = process.env.SITE_TEST_URL || "http://127.0.0.1:4321";
const appOrigin = process.env.APP_TEST_URL || "http://127.0.0.1:4173";
mkdirSync(resolve(root, "artifacts/screenshots"), { recursive: true });
const browser = await chromium.launch(
  process.env.PLAYWRIGHT_BROWSER_CHANNEL === "chromium"
    ? {}
    : { channel: "chrome" },
);
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  locale: "zh-CN",
  permissions: ["clipboard-read", "clipboard-write"],
});
const page = await context.newPage(),
  errors = [],
  external = new Set();
page.on("pageerror", (error) => errors.push(error.message));
page.on("request", (request) => {
  const url = request.url();
  if (
    !url.startsWith(origin) &&
    !url.startsWith(appOrigin) &&
    !url.startsWith("data:") &&
    !url.startsWith("blob:")
  )
    external.add(url);
});
async function waitForServer(url) {
  for (let i = 0; i < 30; i++) {
    try {
      if ((await context.request.get(url)).ok()) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw Error(`Preview unavailable: ${url}`);
}
const paths = [
  "/",
  "/tools/",
  ...catalog.tools.map((tool) => `/tools/${tool.id}/`),
  "/download/",
  "/changelog/",
  "/docs/",
  "/docs/cli/",
  "/docs/web/",
  "/docs/desktop/",
  "/docs/limits/",
  "/privacy/",
  "/about/",
];
const internal = new Set([
  "/robots.txt",
  "/sitemap-index.xml",
  "/sitemap-0.xml",
  "/social.png",
]);
const reports = [];
try {
  await Promise.all([waitForServer(origin), waitForServer(appOrigin)]);
  await page.goto(origin);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  for (const locale of Object.keys(locales)) {
    const t = translator(locale),
      url = (path) => origin + sitePath(locale, path);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(url("/"));
    await expect(page.locator("html")).toHaveAttribute(
      "lang",
      locales[locale].htmlLang,
    );
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      t("site.home.titleLead"),
    );
    await expect(page.locator("#preview-image")).toBeVisible();
    await page.screenshot({
      path: resolve(
        root,
        `artifacts/screenshots/site-${locale}-home-desktop.png`,
      ),
      fullPage: true,
    });
    await page.locator('[data-preview="qr"]').click();
    await expect(page.locator("#preview-image")).toHaveAttribute(
      "src",
      `${locales[locale].images}/workbench-qr.png`,
    );
    await expect(page.locator("#preview-image")).toHaveAttribute(
      "alt",
      t("site.home.qrAlt"),
    );
    await page.locator('[data-preview="qr"]').press("ArrowLeft");
    await expect(page.locator('[data-preview="json"]')).toBeFocused();
    await page.getByRole("button", { name: t("site.nav.theme") }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.getByRole("button", { name: t("site.nav.theme") }).click();
    await page.goto(url("/tools/"));
    await expect(page.locator(".tool-card")).toHaveCount(catalog.tools.length);
    await page
      .getByRole("searchbox", { name: t("site.tools.search") })
      .fill("sha256");
    await expect(page.locator(".tool-card:visible")).toHaveCount(2);
    await page
      .getByRole("searchbox", { name: t("site.tools.search") })
      .fill("nothing-matches-this-query");
    await expect(page.locator("#no-results")).toBeVisible();
    await page
      .getByRole("searchbox", { name: t("site.tools.search") })
      .fill("");
    await page.locator('[data-category="datetime"].filter').click();
    await expect(page.locator(".tool-card:visible")).toHaveCount(4);
    await page.goto(url("/tools/json/"));
    const other = Object.keys(locales).find((id) => id !== locale);
    await page
      .locator("#locale-switch")
      .selectOption(sitePath(other, "/tools/json/"));
    await expect(page).toHaveURL(origin + sitePath(other, "/tools/json/"));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      translator(other)("tool.json.name"),
    );
    await page.goto(url("/tools/json/"));
    await page
      .getByRole("button", { name: t("site.copy"), exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: t("site.copied"), exact: true }),
    ).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
      /^kittray json format/,
    );
    await page.locator(".detail-panel a").first().click();
    await expect(page).toHaveURL(appUrl(appOrigin, locale, "json"));
    await expect(
      page.getByRole("heading", { name: t("tool.json.name"), exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: t("app.example"), exact: true })
      .click();
    await page.getByRole("button", { name: t("app.run"), exact: true }).click();
    await expect(page.getByLabel(t("app.outputContent"))).toHaveValue(
      /9007199254740993/,
    );
    await page.goto(url("/download/"));
    const data = read("site/src/generated/releases.json");
    if (data.releases.length) {
      await expect(page.locator(".release-meta .release-version")).toHaveText(
        data.releases[0].tag,
      );
      await expect(page.locator(".asset-list li")).toHaveCount(
        data.releases[0].assets.length,
      );
    } else {
      await expect(
        page.getByText(t("site.download.unpublished"), { exact: true }),
      ).toBeVisible();
    }
    for (const path of paths) {
      const response = await context.request.get(url(path));
      if (!response.ok()) throw Error(`Broken page: ${url(path)}`);
      const html = await response.text();
      if ((html.match(/<h1(?:\s|>)/g) || []).length !== 1)
        throw Error(`Expected one heading: ${url(path)}`);
      if (!html.includes(`lang="${locales[locale].htmlLang}"`))
        throw Error(`Wrong language metadata: ${url(path)}`);
      for (const language of [
        ...Object.values(locales).map((info) => info.htmlLang),
        "x-default",
      ])
        if (!html.includes(`hreflang="${language}"`))
          throw Error(`Missing alternate ${language}: ${url(path)}`);
      if (
        !html.includes('rel="canonical"') ||
        !html.includes('name="description"')
      )
        throw Error(`Missing metadata: ${url(path)}`);
      for (const [, raw] of html.matchAll(/(?:href|src)="([^"#]+)"/g)) {
        const link = new URL(raw.replaceAll("&amp;", "&"), url(path));
        if (link.origin === new URL(origin).origin) internal.add(link.pathname);
      }
      if (path.startsWith("/docs/"))
        for (const [, link] of html.matchAll(
          /href="(\/(?:docs|tools|download|privacy)[^"]*)"/g,
        )) {
          if (locale !== "en")
            throw Error(
              `Unlocalized documentation link ${link} in ${url(path)}`,
            );
        }
    }
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      for (const path of [
        "/",
        "/tools/",
        "/tools/json/",
        "/docs/cli/",
        "/download/",
        "/changelog/",
      ]) {
        await page.goto(url(path));
        if (
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          )
        )
          throw Error(`Horizontal overflow ${locale}, ${width}px, ${path}`);
        await expect(page.locator("#locale-switch")).toBeVisible();
        await expect(
          page.getByRole("button", { name: t("site.nav.toggle") }),
        ).toBeVisible();
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(url("/"));
    await page.screenshot({
      path: resolve(
        root,
        `artifacts/screenshots/site-${locale}-home-mobile.png`,
      ),
      fullPage: true,
    });
    await page.getByRole("button", { name: t("site.nav.toggle") }).click();
    await expect(page.locator("#mobile-nav")).toBeVisible();
    await page
      .locator("#mobile-nav")
      .getByRole("link", { name: t("site.nav.download"), exact: true })
      .click();
    await expect(page).toHaveURL(url("/download/"));
    await page.screenshot({
      path: resolve(
        root,
        `artifacts/screenshots/site-${locale}-download-mobile.png`,
      ),
      fullPage: true,
    });
    const notFound = await context.request.get(url("/does-not-exist/"));
    expect(notFound.status()).toBe(404);
    await page.goto(url("/does-not-exist/"));
    await expect(
      page.getByRole("heading", {
        name: t("site.notFound.heading"),
        exact: true,
      }),
    ).toBeVisible();
    reports.push({
      locale,
      pages: paths.length,
      languageSwitch: true,
      appDeepLink: true,
      mobile: true,
      copy: true,
      themePersistence: true,
    });
  }
  for (const path of internal) {
    if (!(await context.request.get(origin + path)).ok())
      throw Error(`Broken internal resource: ${path}`);
  }
  const sitemap = await (
    await context.request.get(origin + "/sitemap-0.xml")
  ).text();
  for (const locale of Object.keys(locales))
    if (!sitemap.includes(sitePath(locale, "/tools/json/")))
      throw Error(`Missing sitemap language: ${locale}`);
  expect(errors).toEqual([]);
  expect([...external]).toEqual([]);
  writeFileSync(
    resolve(root, "artifacts/site-test-report.json"),
    JSON.stringify(
      {
        passed: true,
        origin,
        pages: paths.length * reports.length,
        tools: catalog.tools.length,
        internalResources: internal.size,
        locales: reports,
        responsiveWidths: [320, 390, 1440],
        externalRequests: [],
        pageErrors: [],
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    `Website: ${paths.length * reports.length} localized pages, ${internal.size} resources, language switching, app links, metadata, and mobile layouts passed.`,
  );
} finally {
  await browser.close();
}
