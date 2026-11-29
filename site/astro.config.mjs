import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import locales from "../shared/i18n/locales.json" with { type: "json" };
import localizedLinks from "../scripts/markdown-local-links.mjs";
import { satteri } from "@astrojs/markdown-satteri";

export default defineConfig({
  output: "static",
  site: process.env.SITE_URL || "http://127.0.0.1:4321",
  trailingSlash: "always",
  i18n: {
    defaultLocale: "en",
    locales: Object.keys(locales),
    routing: { prefixDefaultLocale: false },
  },
  integrations: [
    sitemap({
      filter: (page) => !new URL(page).pathname.includes("404.html"),
      i18n: {
        defaultLocale: "en",
        locales: Object.fromEntries(
          Object.entries(locales).map(([id, info]) => [id, info.htmlLang]),
        ),
      },
    }),
  ],
  markdown: { processor: satteri({ mdastPlugins: [localizedLinks] }) },
  server: { host: "127.0.0.1", port: 4321 },
});
