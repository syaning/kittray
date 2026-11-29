import { readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import locales from "../shared/i18n/locales.json" with { type: "json" };
const root = resolve(import.meta.dirname, "../site/dist");
// Astro's directory output needs a flat 404.html for each locale directory.
for (const locale of Object.keys(locales).filter((locale) => locale !== "en")) {
  const path = resolve(root, locale, "404.html");
  const generated = resolve(path, "index.html");
  if (!existsSync(generated)) continue;
  const html = readFileSync(generated, "utf8");
  rmSync(path, { recursive: true });
  writeFileSync(path, html);
}
