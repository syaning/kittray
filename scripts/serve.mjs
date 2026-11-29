import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { resolve, extname, dirname } from "node:path";
const root = resolve(process.argv[2] || "web/dist");
const port = Number(process.env.PORT || process.argv[3] || 4173);
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};
createServer(async (req, res) => {
  let requested = root;
  try {
    const pathname = decodeURIComponent(
      new URL(req.url, "http://localhost").pathname,
    );
    let p = resolve(root, "." + pathname);
    if (!p.startsWith(root + "/") && p !== root) {
      res.writeHead(403);
      res.end();
      return;
    }
    requested = p;
    if ((await stat(p)).isDirectory()) p = resolve(p, "index.html");
    const b = await readFile(p);
    res.writeHead(200, {
      "Content-Type": types[extname(p)] || "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    res.end(b);
  } catch {
    let directory = dirname(requested);
    while (directory === root || directory.startsWith(root + "/")) {
      try {
        const page = await readFile(resolve(directory, "404.html"));
        res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
        res.end(page);
        return;
      } catch {}
      if (directory === root) break;
      directory = dirname(directory);
    }
    res.writeHead(404);
    res.end("Not found");
  }
}).listen(port, "127.0.0.1", () =>
  console.log(`kittray: http://127.0.0.1:${port}`),
);
