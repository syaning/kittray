import { spawnSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";

const root = resolve(import.meta.dirname, "..");
const cwd = resolve(root, "site");
const task = process.argv[2] || "build";
if (!["build", "dev", "check"].includes(task))
  throw new Error(`Unknown website task: ${task}`);
const env = { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" };
function run(args, workdir) {
  const result = spawnSync(process.execPath, args, {
    cwd: workdir,
    env,
    stdio: "inherit",
  });
  if (result.status !== 0) process.exit(result.status || 1);
}
const generated = resolve(cwd, "src/generated/releases.json");
if (task === "build" || !existsSync(generated))
  run([resolve(root, "scripts/sync-releases.mjs")], root);
const require = createRequire(resolve(cwd, "package.json"));
const manifest = require.resolve("astro/package.json");
const metadata = JSON.parse(readFileSync(manifest, "utf8"));
const cli = resolve(dirname(manifest), metadata.bin.astro);
run([cli, task, ...(task === "dev" ? ["--host", "127.0.0.1"] : [])], cwd);
if (task === "build") run([resolve(root, "scripts/finish-site.mjs")], root);
