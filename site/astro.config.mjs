import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  output: "static",
  site: process.env.SITE_URL || "http://127.0.0.1:4321",
  trailingSlash: "always",
  integrations: [sitemap()],
  server: { host: "127.0.0.1", port: 4321 },
});
