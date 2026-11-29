import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { mkdirSync, rmSync, cpSync, symlinkSync, readFileSync } from "node:fs";
const root = resolve(import.meta.dirname, "..");
const { version } = JSON.parse(
  readFileSync(resolve(root, "package.json"), "utf8"),
);
function run(cmd, args, cwd = root) {
  const p = spawnSync(cmd, args, { cwd, stdio: "inherit" });
  if (p.status !== 0) process.exit(p.status || 1);
}
run(
  process.execPath,
  [resolve(root, "node_modules/@tauri-apps/cli/tauri.js"), "build", "--ci"],
  resolve(root, "apps/desktop"),
);
if (process.platform === "darwin") {
  const stage = resolve(root, ".cache/dmg-stage");
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });
  cpSync(
    resolve(root, "target/release/bundle/macos/kittray.app"),
    resolve(stage, "kittray.app"),
    { recursive: true },
  );
  symlinkSync("/Applications", resolve(stage, "Applications"));
  const dir = resolve(root, "target/release/bundle/dmg");
  mkdirSync(dir, { recursive: true });
  run("hdiutil", [
    "create",
    "-volname",
    "kittray",
    "-srcfolder",
    stage,
    "-ov",
    "-format",
    "UDZO",
    resolve(
      dir,
      `kittray_${version}_${process.arch === "arm64" ? "aarch64" : "x86_64"}.dmg`,
    ),
  ]);
}
