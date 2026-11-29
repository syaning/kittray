import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "kittray-site",
    compatibilityDate: "2026-11-29",
    workersDev: true,
    observability: {
      enabled: true,
      logs: { enabled: true },
      traces: { enabled: true, headSamplingRate: 0.01 },
    },
    assets: {
      htmlHandling: "auto-trailing-slash",
      notFoundHandling: "404-page",
    },
  },
});
