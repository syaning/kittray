import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
const root = resolve(import.meta.dirname, "..");
function run(cmd, args) {
  const p = spawnSync(cmd, args, { cwd: root, stdio: "inherit" });
  if (p.status !== 0) process.exit(p.status || 1);
}
run("cargo", [
  "build",
  "--release",
  "--locked",
  "-p",
  "kittray-wasm",
  "--target",
  "wasm32-unknown-unknown",
]);
const bindgen =
  process.env.WASM_BINDGEN || resolve(root, ".tools/bin/wasm-bindgen");
if (!existsSync(bindgen)) {
  console.error(
    "Install: cargo install wasm-bindgen-cli --version 0.2.100 --locked --root .tools",
  );
  process.exit(1);
}
rmSync(resolve(root, "web/public/wasm"), { recursive: true, force: true });
mkdirSync(resolve(root, "web/public/wasm"), { recursive: true });
run(bindgen, [
  "target/wasm32-unknown-unknown/release/kittray_wasm.wasm",
  "--target",
  "web",
  "--out-dir",
  "web/public/wasm",
]);
