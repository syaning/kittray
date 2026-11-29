import { chromium, expect } from "@playwright/test";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
const origin = new URL(process.env.APP_TEST_URL || "http://127.0.0.1:4173")
  .origin;
const catalog = JSON.parse(
  readFileSync(new URL("../catalog.json", import.meta.url)),
);
const vectors = JSON.parse(
  readFileSync(new URL("./vectors.json", import.meta.url)),
);
mkdirSync("artifacts/screenshots", { recursive: true });
const browser = await chromium.launch(
  process.env.PLAYWRIGHT_BROWSER_CHANNEL === "chromium"
    ? { headless: true }
    : { channel: "chrome", headless: true },
);
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  acceptDownloads: true,
});
const page = await context.newPage();
const errors = [];
const external = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("request", (r) => {
  if (
    !r.url().startsWith(origin + "/") &&
    !r.url().startsWith("data:") &&
    !r.url().startsWith("blob:")
  )
    external.push(r.url());
});
try {
  // Seed an old application cache before the renamed service worker activates.
  await page.goto(`${origin}/sw.js`);
  await page.evaluate(() => caches.open("toolkits-rename-test").then(() => {}));
  await page.goto(origin);
  await expect(page).toHaveTitle("kittray · 开发与办公工具箱");
  await expect(page.locator(".brand")).toContainText("kittray");
  await expect(
    page.getByRole("heading", { name: "小工具，大有用处。" }),
  ).toBeVisible();
  await expect(page.locator(".tool-card")).toHaveCount(46);
  await page.screenshot({ path: "artifacts/screenshots/web-home.png" });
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
    for (const c of vectors) {
      const req = { ...c.request };
      if (["qr-read", "image-resize", "image-convert"].includes(req.tool))
        req.bytes = fixture;
      const r = JSON.parse(wasm.execute(JSON.stringify(req)));
      if (r.ok !== c.ok) failures.push({ case: c.name, response: r });
      else if (c.text !== undefined && r.output.text !== c.text)
        failures.push({
          case: c.name,
          expected: c.text,
          actual: r.output.text,
        });
      else if (c.contains !== undefined && !r.output.text.includes(c.contains))
        failures.push({
          case: c.name,
          expected: c.contains,
          actual: r.output.text,
        });
    }
    const session = new wasm.HashSession("sha256");
    session.update(new TextEncoder().encode("hel"));
    session.update(new TextEncoder().encode("lo"));
    const streamed = JSON.parse(session.finish("hex", "")).text;
    session.free();
    return { vectors: vectors.length, failures, streamed };
  }, vectors);
  if (results.failures.length)
    throw new Error(JSON.stringify(results.failures, null, 2));
  if (
    results.streamed !==
    "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"
  )
    throw Error("WASM streaming digest failed");
  console.log("Browser WASM:", results.vectors, "semantic vectors passed");
  let uiOperations = 0;
  for (const t of catalog.tools) {
    await page.goto(`${origin}/#/tools/${t.id}`);
    await expect(
      page.getByRole("heading", { name: t.name, exact: true }),
    ).toBeVisible();
    for (const o of t.operations) {
      await page.getByRole("tab", { name: o.label, exact: true }).click();
      await page.getByRole("button", { name: "示例", exact: true }).click();
      if (t.inputKind === "image")
        await expect(page.locator(".drop-zone strong")).toContainText(".png");
      if (t.id === "lines" && o.id === "split")
        await page.getByLabel("输入内容").fill("apple, banana, orange");
      await page
        .getByRole("button", {
          name: t.inputKind === "none" ? "生成结果" : "运行工具",
          exact: true,
        })
        .click();
      await expect(page.locator(".success-text")).toBeVisible({
        timeout: 20000,
      });
      await expect(page.getByRole("alert")).toHaveCount(0);
      uiOperations++;
      console.log("UI passed:", t.id + "/" + o.id);
    }
  }
  await page.goto(`${origin}/#/tools/json`);
  await page.getByRole("tab", { name: "格式化", exact: true }).click();
  await page.getByRole("button", { name: "示例", exact: true }).click();
  await page.getByRole("button", { name: "运行工具", exact: true }).click();
  await expect(page.getByLabel("输出结果")).toContainText("");
  await expect(page.getByLabel("输出结果")).toHaveValue(/9007199254740993/);
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出", exact: true }).click();
  const download = await downloadEvent;
  await download.saveAs("artifacts/screenshots/exported-json.json");
  await page.screenshot({ path: "artifacts/screenshots/web-json.png" });
  await page.getByRole("tab", { name: "树形查看", exact: true }).click();
  await page.getByRole("button", { name: "运行工具", exact: true }).click();
  await expect(
    page.frameLocator("iframe").locator("details").first(),
  ).toBeVisible();
  await page.goto(`${origin}/#/tools/qr`);
  await page.getByRole("button", { name: "示例", exact: true }).click();
  await page.getByRole("button", { name: "运行工具", exact: true }).click();
  await expect(page.getByAltText("生成结果")).toBeVisible();
  await page.screenshot({ path: "artifacts/screenshots/web-qr.png" });
  await page.getByRole("button", { name: "切换主题", exact: true }).click();
  await page.screenshot({ path: "artifacts/screenshots/web-light.png" });
  await page.goto(`${origin}/`);
  await page.getByLabel("筛选工具").fill("sha256");
  await expect(page.locator(".tool-card")).toHaveCount(1);
  await page.getByLabel("筛选工具").fill("");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "artifacts/screenshots/web-mobile.png" });
  if (
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  )
    throw Error("Mobile viewport overflow");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const registrations = await navigator.serviceWorker.getRegistrations();
    if (!registrations.length) throw Error("No offline worker");
    const home = await caches.match(new URL("./", registrations[0].scope).href);
    if (!home || home.redirected)
      throw Error("Offline home must cache a direct directory response");
    const cacheNames = await caches.keys();
    if (cacheNames.some((name) => name.startsWith("toolkits-")))
      throw Error("Legacy application cache was not removed");
    if (!cacheNames.some((name) => name.startsWith("kittray-")))
      throw Error("Renamed application cache was not created");
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".tool-card")).toHaveCount(46);
  await page.goto(`${origin}/#/tools/calculator`);
  await page.getByLabel("输入内容").fill("0.1+0.2");
  await page.getByRole("button", { name: "运行工具", exact: true }).click();
  await expect(page.getByLabel("输出结果")).toHaveValue("0.3");
  await context.setOffline(false);
  if (errors.length) throw Error("Browser errors: " + JSON.stringify(errors));
  if (external.length)
    throw Error("Unexpected network requests: " + JSON.stringify(external));
  writeFileSync(
    "artifacts/web-test-report.json",
    JSON.stringify(
      {
        project: "kittray",
        origin,
        passed: true,
        vectors: results.vectors,
        uiTools: catalog.tools.length,
        uiOperations,
        offline: true,
        legacyCacheMigration: true,
        mobile: true,
        download: true,
        externalRequests: external,
        pageErrors: errors,
      },
      null,
      2,
    ),
  );
  console.log("All browser, UI, export, responsive and offline tests passed.");
} finally {
  await browser.close();
}
