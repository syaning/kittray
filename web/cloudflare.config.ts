import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "kittray-app",
    compatibilityDate: "2026-11-29",
    workersDev: true,
    observability: {
      enabled: true,
      logs: { enabled: true },
      traces: { enabled: true, headSamplingRate: 0.01 },
    },
    assets: { notFoundHandling: "none" },
  },
});
