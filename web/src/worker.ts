import type { Request, Response } from "./runtime";
let wasm: any;
let init: Promise<any> | undefined;
self.onmessage = async ({ data }) => {
  const { id, request, file, wasmUrl } = data as {
    id: number;
    request: Request;
    file?: File;
    wasmUrl: string;
  };
  try {
    init ??= import(/* @vite-ignore */ wasmUrl).then(async (m) => {
      await m.default();
      wasm = m;
      return m;
    });
    await init;
    if (file && request.tool === "hash") {
      const session = new wasm.HashSession(
        request.op === "all"
          ? "all"
          : String(request.options.algorithm || "sha256"),
      );
      try {
        for (let start = 0; start < file.size; start += 1024 * 1024) {
          session.update(
            new Uint8Array(
              await file.slice(start, start + 1024 * 1024).arrayBuffer(),
            ),
          );
          self.postMessage({
            id,
            progress: Math.min(
              100,
              Math.round(((start + 1024 * 1024) / file.size) * 100),
            ),
          });
        }
        const output = JSON.parse(
          session.finish(
            String(request.options.format || "hex"),
            String(request.options.expected || ""),
          ),
        );
        self.postMessage({ id, response: { ok: true, output, warnings: [] } });
      } finally {
        session.free();
      }
      return;
    }
    const response: Response = JSON.parse(
      wasm.execute(JSON.stringify(request)),
    );
    self.postMessage({ id, response });
  } catch (e) {
    self.postMessage({
      id,
      response: {
        ok: false,
        error: {
          code: "RUNTIME_ERROR",
          message: e instanceof Error ? e.message : String(e),
        },
        warnings: [],
      },
    });
  }
};
