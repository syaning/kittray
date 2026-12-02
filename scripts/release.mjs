import { spawnSync } from "node:child_process";
import { resolve, basename } from "node:path";
import {
  mkdirSync,
  cpSync,
  copyFileSync,
  writeFileSync,
  readdirSync,
  readFileSync,
  statSync,
  chmodSync,
  rmSync,
  existsSync,
} from "node:fs";
import { createHash } from "node:crypto";
const root = resolve(import.meta.dirname, "..");
const { version } = JSON.parse(
  readFileSync(resolve(root, "package.json"), "utf8"),
);
const catalog = JSON.parse(readFileSync(resolve(root, "catalog.json"), "utf8"));
const dest = resolve(root, "artifacts/release");
const app = resolve(root, "target/release/bundle/macos/kittray.app");
const dmg = resolve(
  root,
  `target/release/bundle/dmg/kittray_${version}_aarch64.dmg`,
);
function run(cmd, args) {
  const p = spawnSync(cmd, args, { cwd: root, stdio: "inherit" });
  if (p.status !== 0) process.exit(p.status || 1);
}
if (
  !existsSync(resolve(root, "target/release/kittray")) ||
  !existsSync(resolve(root, "web/dist/index.html"))
)
  throw Error("Build CLI and Web before release");
if (process.platform === "darwin" && (!existsSync(app) || !existsSync(dmg)))
  throw Error("Build the current desktop version before release");
rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });
copyFileSync(resolve(root, "target/release/kittray"), resolve(dest, "kittray"));
chmodSync(resolve(dest, "kittray"), 0o755);
copyFileSync(resolve(root, "README.md"), resolve(dest, "README.md"));
copyFileSync(resolve(root, "catalog.json"), resolve(dest, "catalog.json"));
for (const file of [
  "cli-test-report.json",
  "web-test-report.json",
  "images-test-report.json",
  "pdf-test-report.json",
  "desktop-test-report.json",
])
  if (existsSync(resolve(root, "artifacts", file)))
    copyFileSync(resolve(root, "artifacts", file), resolve(dest, file));
for (const name of ["LICENSE", "THIRD_PARTY_NOTICES.md"])
  copyFileSync(resolve(root, name), resolve(dest, name));
const cliStage = resolve(root, ".cache/release-cli");
rmSync(cliStage, { recursive: true, force: true });
mkdirSync(cliStage, { recursive: true });
for (const file of [
  "kittray",
  "README.md",
  "catalog.json",
  "LICENSE",
  "THIRD_PARTY_NOTICES.md",
])
  copyFileSync(resolve(dest, file), resolve(cliStage, file));
chmodSync(resolve(cliStage, "kittray"), 0o755);
run("tar", [
  "-czf",
  resolve(dest, `kittray-cli-${version}-macos-arm64.tar.gz`),
  "-C",
  cliStage,
  ".",
]);
const webStage = resolve(root, ".cache/kittray-web");
rmSync(webStage, { recursive: true, force: true });
cpSync(resolve(root, "web/dist"), webStage, { recursive: true });
copyFileSync(
  resolve(root, "scripts/serve-web.py"),
  resolve(webStage, "start.py"),
);
copyFileSync(resolve(root, "README.md"), resolve(webStage, "README.md"));
for (const name of ["LICENSE", "THIRD_PARTY_NOTICES.md"])
  copyFileSync(resolve(root, name), resolve(webStage, name));
writeFileSync(
  resolve(webStage, "start-web.command"),
  '#!/bin/sh\nKITTRAY_WEB_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"\nexec python3 "$KITTRAY_WEB_DIR/start.py"\n',
);
chmodSync(resolve(webStage, "start-web.command"), 0o755);
if (process.platform === "darwin") {
  run("python3", [
    resolve(root, "scripts/package-web.py"),
    webStage,
    resolve(dest, `kittray-web-${version}.zip`),
  ]);
  run("ditto", [
    "-c",
    "-k",
    "--sequesterRsrc",
    "--keepParent",
    app,
    resolve(dest, `kittray_${version}_aarch64.app.zip`),
  ]);
  copyFileSync(dmg, resolve(dest, `kittray_${version}_aarch64.dmg`));
  run("codesign", ["--verify", "--deep", "--strict", app]);
} else {
  run("zip", ["-qr", resolve(dest, `kittray-web-${version}.zip`), webStage]);
}
const files = readdirSync(dest).filter(
  (n) =>
    n !== "SHA256SUMS" &&
    n !== "release-manifest.json" &&
    statSync(resolve(dest, n)).isFile(),
);
const entries = files.map((name) => ({
  name,
  bytes: statSync(resolve(dest, name)).size,
  sha256: createHash("sha256")
    .update(readFileSync(resolve(dest, name)))
    .digest("hex"),
}));
writeFileSync(
  resolve(dest, "SHA256SUMS"),
  entries
    .filter((file) => /\.(dmg|zip|tar\.gz)$/.test(file.name))
    .map((f) => `${f.sha256}  ${f.name}`)
    .join("\n") + "\n",
);
writeFileSync(
  resolve(dest, "release-manifest.json"),
  JSON.stringify(
    {
      name: "kittray",
      version,
      builtAt: new Date().toISOString(),
      platform: process.platform,
      architecture: process.arch,
      categories: catalog.categories.length,
      tools: catalog.tools.length,
      operations: catalog.tools.reduce(
        (n, tool) => n + tool.operations.length,
        0,
      ),
      files: entries,
    },
    null,
    2,
  ) + "\n",
);
console.log("Release artifacts:", dest);
for (const e of entries)
  console.log(e.name, `${(e.bytes / 1024 / 1024).toFixed(2)} MiB`);
