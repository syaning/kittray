import { spawnSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";

const root = resolve(import.meta.dirname, "..");
const target = process.argv[2];
const skipBuild = process.argv.includes("--skip-build");
if (!["site", "app"].includes(target))
  throw new Error("Choose a deployment target: site or app");
const env = {
  ...process.env,
  CF_SEND_TELEMETRY: "false",
  ASTRO_TELEMETRY_DISABLED: "1",
};
function run(cmd, args, cwd = root) {
  const child = spawnSync(cmd, args, { cwd, env, stdio: "inherit" });
  if (child.status !== 0) process.exit(child.status || 1);
}
if (target === "site") {
  for (const name of ["SITE_URL", "PUBLIC_APP_URL"]) {
    const value = env[name];
    if (!value)
      throw new Error(
        `${name} must be set to the deployed HTTPS origin before publishing the website`,
      );
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== "/" ||
      url.hostname === "localhost" ||
      url.hostname.endsWith(".localhost") ||
      url.hostname === "127.0.0.1" ||
      url.hostname === "[::1]" ||
      url.hostname.includes("ACCOUNT-SUBDOMAIN".toLowerCase()) ||
      ["example.com", "example.org", "example.net"].includes(url.hostname) ||
      url.hostname.endsWith(".example")
    )
      throw new Error(`${name} must be an HTTPS origin`);
  }
}
if (!skipBuild) run("pnpm", [target === "site" ? "build:site" : "build:web"]);
const cwd = resolve(root, target === "site" ? "site" : "web");
if (!existsSync(resolve(cwd, "dist/index.html")))
  throw new Error(`Missing ${target} build`);
const require = createRequire(resolve(root, "package.json"));
const manifest = require.resolve("cf/package.json");
const metadata = JSON.parse(readFileSync(manifest, "utf8"));
const executable = resolve(
  dirname(manifest),
  typeof metadata.bin === "string" ? metadata.bin : metadata.bin.cf,
);
run(process.execPath, [executable, "deploy", "./dist", "--no-provision"], cwd);
