export type Request = {
  locale?: string;
  tool: string;
  op: string;
  input: string;
  secondary: string;
  options: Record<string, unknown>;
  bytes?: string;
  now?: string;
};
export type Output = {
  text: string;
  data?: unknown;
  html?: string;
  binary?: string;
  mediaType?: string;
  fileName?: string;
};
export type Response = {
  ok: boolean;
  output?: Output;
  error?: { code: string; message: string };
  warnings: string[];
};
let worker: Worker | undefined;
let seq = 0;
const pending = new Map<
  number,
  {
    resolve: (r: Response) => void;
    reject: (e: Error) => void;
    progress?: (n: number) => void;
  }
>();
export const desktop =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
export const isBatchImageTool = (id: string) =>
  ["image-convert", "image-compress", "image-icon"].includes(id);
export const isPdfTool = (id: string) => id.startsWith("pdf-");
function getWorker() {
  if (!worker) {
    worker = new Worker(new URL("./worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = ({ data }) => {
      const p = pending.get(data.id);
      if (!p) return;
      if (data.progress !== undefined) {
        p.progress?.(data.progress);
        return;
      }
      pending.delete(data.id);
      p.resolve(data.response);
    };
    worker.onerror = (e) => {
      for (const p of pending.values()) p.reject(new Error(e.message));
      pending.clear();
      worker?.terminate();
      worker = undefined;
    };
  }
  return worker;
}
export async function execute(
  request: Request,
  file?: File,
  progress?: (n: number) => void,
): Promise<Response> {
  // Worker termination can interrupt image encoding on desktop as well as web.
  if (
    desktop &&
    !isBatchImageTool(request.tool) &&
    !isPdfTool(request.tool) &&
    !(file && request.tool === "hash")
  ) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<Response>("execute", { request });
  }
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, progress });
    getWorker().postMessage({
      id,
      request,
      file,
      wasmUrl: new URL("wasm/kittray_wasm.js", document.baseURI).href,
    });
  });
}
export function cancel() {
  worker?.terminate();
  worker = undefined;
  for (const p of pending.values()) p.reject(new Error("Task canceled"));
  pending.clear();
}
export function toBase64(buffer: ArrayBuffer) {
  let binary = "";
  for (const chunk of new Uint8Array(buffer).reduce<Uint8Array[]>(
    (a, _, i, b) => {
      if (i % 32768 === 0) a.push(b.subarray(i, i + 32768));
      return a;
    },
    [],
  ))
    binary += String.fromCharCode(...chunk);
  return btoa(binary);
}
export function binaryBlob(out: Output) {
  const raw = atob(out.binary!);
  return new Blob([Uint8Array.from(raw, (c) => c.charCodeAt(0))], {
    type: out.mediaType || "application/octet-stream",
  });
}
