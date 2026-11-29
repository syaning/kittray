import { chromium, expect } from "@playwright/test";
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const origin = process.env.SITE_TEST_URL || "http://127.0.0.1:4321";
const appOrigin = process.env.APP_TEST_URL || "http://127.0.0.1:4173";
const root = resolve(import.meta.dirname, "..");
const catalog = JSON.parse(readFileSync(resolve(root, "catalog.json"), "utf8"));
mkdirSync(resolve(root, "artifacts/screenshots"), { recursive: true });
const browser = await chromium.launch(
  process.env.PLAYWRIGHT_BROWSER_CHANNEL === "chromium"
    ? {}
    : { channel: "chrome" },
);
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  permissions: ["clipboard-read", "clipboard-write"],
});
const page = await context.newPage();
const errors = [];
const external = new Set();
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
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      const response = await context.request.get(url);
      if (response.ok()) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`Preview server unavailable: ${url}`);
}
try {
  await Promise.all([waitForServer(origin), waitForServer(appOrigin)]);
  await page.goto(origin);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Small tools.Room to think.",
  );
  await expect(page.locator("#preview-image")).toBeVisible();
  await page.screenshot({
    path: resolve(root, "artifacts/screenshots/site-home-desktop.png"),
    fullPage: true,
  });
  await page.getByRole("tab", { name: "QR codes", exact: true }).click();
  await expect(page.locator("#preview-image")).toHaveAttribute(
    "src",
    "/images/workbench-qr.png",
  );
  await page
    .getByRole("tab", { name: "QR codes", exact: true })
    .press("ArrowLeft");
  await expect(
    page.getByRole("tab", { name: "JSON", exact: true }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Switch color theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Switch color theme" }).click();
  await page.goto(`${origin}/tools/`);
  await expect(page.locator(".tool-card")).toHaveCount(46);
  await page.getByRole("searchbox", { name: "Search tools" }).fill("sha256");
  await expect(page.locator(".tool-card:visible")).toHaveCount(2);
  await expect(
    page.getByRole("heading", { name: "File & text hashes", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "HMAC calculator", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("searchbox", { name: "Search tools" })
    .fill("nothing-matches-this-query");
  await expect(page.locator("#no-results")).toBeVisible();
  await page.getByRole("searchbox", { name: "Search tools" }).fill("");
  await page.getByRole("button", { name: "Date & time", exact: true }).click();
  await expect(page.locator(".tool-card:visible")).toHaveCount(4);
  await page.goto(`${origin}/tools/json/`);
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Copied", exact: true }),
  ).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  if (!copied.startsWith("kittray json format"))
    throw new Error("CLI command copy failed");
  await page
    .getByRole("link", { name: "Open json formatter", exact: true })
    .click();
  await expect(page).toHaveURL(`${appOrigin}/#/tools/json`);
  await expect(
    page.getByRole("heading", { name: "JSON 工具", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "示例", exact: true }).click();
  await page.getByRole("button", { name: "运行工具", exact: true }).click();
  await expect(page.getByLabel("输出结果")).toHaveValue(/9007199254740993/);

  await page.goto(`${origin}/download/`);
  const releaseData = JSON.parse(
    readFileSync(resolve(root, "site/src/generated/releases.json"), "utf8"),
  );
  if (releaseData.releases.length) {
    const release = releaseData.releases[0];
    await expect(page.locator(".release-meta .release-version")).toHaveText(
      release.tag,
    );
    await expect(page.locator(".release-meta")).toContainText("Published");
    await expect(page.locator(".asset-list li")).toHaveCount(
      release.assets.length,
    );
  } else {
    await expect(
      page.getByText(
        "The first downloadable release has not been published yet.",
        { exact: false },
      ),
    ).toBeVisible();
    await expect(page.locator(".asset-list")).toHaveCount(0);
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
    "/social.png",
  ]);
  for (const path of paths) {
    const response = await context.request.get(origin + path);
    if (!response.ok()) throw new Error(`Broken page: ${path}`);
    const html = await response.text();
    if ((html.match(/<h1(?:\s|>)/g) || []).length !== 1)
      throw new Error(`Expected one page heading: ${path}`);
    if (
      !html.includes('rel="canonical"') ||
      !html.includes('name="description"')
    )
      throw new Error(`Missing metadata: ${path}`);
    for (const [, raw] of html.matchAll(/(?:href|src)="([^"#]+)"/g)) {
      const url = new URL(raw.replaceAll("&amp;", "&"), origin + path);
      if (url.origin === origin) internal.add(url.pathname);
    }
  }
  for (const path of internal) {
    const response = await context.request.get(origin + path);
    if (!response.ok())
      throw new Error(`Broken internal link or resource: ${path}`);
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
      await page.goto(origin + path);
      if (
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        )
      )
        throw new Error(`Horizontal overflow at ${width}px: ${path}`);
      await expect(
        page.getByRole("button", { name: "Toggle navigation" }),
      ).toBeVisible();
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin);
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  await expect(page.locator("#mobile-nav")).toBeVisible();
  await page
    .locator("#mobile-nav")
    .getByRole("link", { name: "Download", exact: true })
    .click();
  await expect(page).toHaveURL(`${origin}/download/`);
  await page.screenshot({
    path: resolve(root, "artifacts/screenshots/site-download-mobile.png"),
    fullPage: true,
  });
  await page.goto(origin);
  await page.screenshot({
    path: resolve(root, "artifacts/screenshots/site-home-mobile.png"),
    fullPage: true,
  });
  await page.goto(`${origin}/does-not-exist/`);
  await expect(
    page.getByRole("heading", { name: "A little off the workbench." }),
  ).toBeVisible();
  if (errors.length)
    throw new Error(`Browser errors: ${JSON.stringify(errors)}`);
  if (external.size)
    throw new Error(
      `Unexpected external requests: ${[...external].join(", ")}`,
    );
  writeFileSync(
    resolve(root, "artifacts/site-test-report.json"),
    JSON.stringify(
      {
        passed: true,
        pages: paths.length,
        tools: catalog.tools.length,
        internalResources: internal.size,
        commandCopy: true,
        appDeepLink: true,
        responsiveWidths: [320, 390, 1440],
        themePersistence: true,
        externalRequests: [],
        pageErrors: [],
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    `Website: ${paths.length} pages, ${internal.size} internal resources, interactions, tool deep link, and responsive layouts passed.`,
  );
} finally {
  await browser.close();
}
