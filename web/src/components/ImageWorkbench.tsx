import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  ImagePlus,
  Info,
  LoaderCircle,
  Play,
  Trash2,
  Upload,
  X,
  AlertCircle,
} from "lucide-react";
import { zip } from "fflate";
import type { Locale } from "../../../shared/i18n";
import { translator } from "../../../shared/i18n/app";
import { translateDiagnostic } from "../../../shared/i18n/diagnostics";
import {
  binaryBlob,
  cancel,
  desktop,
  execute,
  toBase64,
  type Output,
} from "../runtime";

type Field = {
  id: string;
  label: string;
  type: string;
  default: unknown;
  choices?: { value: string; label: string }[];
};
type Tool = { id: string; options: Field[] };
type Item = {
  id: number;
  file: File;
  status: "ready" | "running" | "done" | "error" | "canceled";
  output?: Output;
  blob?: Blob;
  name?: string;
  error?: string;
  warnings?: string[];
};
const MAX_INPUT = 128 * 1024 * 1024;
const MAX_OUTPUT = 120 * 1024 * 1024;
let sequence = 0;
const bytesLabel = (n: number) =>
  n < 1024
    ? `${n} B`
    : n < 1024 * 1024
      ? `${(n / 1024).toFixed(1)} KiB`
      : `${(n / 1024 / 1024).toFixed(2)} MiB`;
function outputName(name: string, extension: string, used: Set<string>) {
  let stem =
    Array.from(
      name
        .replace(/\.[^.]*$/, "")
        .replace(/[\x00-\x1f/\\:<>"|?*]/g, "")
        .replace(/^[ .]+|[ .]+$/g, ""),
    )
      .slice(0, 100)
      .join("") || "image";
  let result = `${stem}-converted.${extension}`,
    i = 2;
  while (used.has(result.toLowerCase()))
    result = `${stem}-converted-${i++}.${extension}`;
  used.add(result.toLowerCase());
  return result;
}
async function saveBlob(blob: Blob, name: string) {
  if (desktop) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("save_output", {
      name,
      text: "",
      binary: toBase64(await blob.arrayBuffer()),
    });
  } else {
    const url = URL.createObjectURL(blob),
      link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}
export function ImageWorkbench({
  locale,
  tool,
}: {
  locale: Locale;
  tool: Tool;
}) {
  const tx = translator(locale);
  const [items, setItems] = useState<Item[]>([]);
  const [selected, setSelected] = useState<number>();
  const [options, setOptions] = useState<Record<string, unknown>>(() =>
    Object.fromEntries(tool.options.map((f) => [f.id, f.default])),
  );
  const [busy, setBusy] = useState(false),
    [exporting, setExporting] = useState(false),
    [message, setMessage] = useState("");
  const [originalUrl, setOriginalUrl] = useState(""),
    [resultUrl, setResultUrl] = useState("");
  const upload = useRef<HTMLInputElement>(null),
    revision = useRef(0),
    mounted = useRef(true),
    itemsRef = useRef(items);
  itemsRef.current = items;
  const active = items.find((i) => i.id === selected) || items[0];
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      revision.current++;
      cancel();
    };
  }, []);
  useEffect(() => {
    if (!active) {
      setOriginalUrl("");
      setResultUrl("");
      return;
    }
    const original = URL.createObjectURL(active.file);
    const result = active.blob ? URL.createObjectURL(active.blob) : "";
    setOriginalUrl(original);
    setResultUrl(result);
    return () => {
      URL.revokeObjectURL(original);
      if (result) URL.revokeObjectURL(result);
    };
  }, [active?.id, active?.blob]);
  const done = items.filter((i) => i.status === "done");
  const addFiles = (files: File[]) => {
    if (busy) return;
    const current = itemsRef.current;
    if (current.length + files.length > 100) {
      setMessage(tx("app.imageBatchFileLimit"));
      return;
    }
    if (
      current.reduce((n, i) => n + i.file.size, 0) +
        files.reduce((n, f) => n + f.size, 0) >
      MAX_INPUT
    ) {
      setMessage(tx("app.imageBatchInputLimit"));
      return;
    }
    const added = files.map((file) => ({
      id: ++sequence,
      file,
      status: "ready" as const,
    }));
    setItems([...current, ...added]);
    setSelected(selected ?? added[0]?.id);
    setMessage("");
  };
  const updateOptions = (id: string, value: unknown) => {
    if (busy) return;
    setOptions((old) => ({
      ...old,
      [id]: value,
      ...(id === "format" && value === "bmp" ? { metadata: "strip" } : {}),
    }));
    setItems((old) =>
      old.map(({ file, id }) => ({ file, id, status: "ready" })),
    );
    setMessage("");
  };
  const run = async () => {
    if (busy || !itemsRef.current.length) return;
    const version = ++revision.current;
    setBusy(true);
    setMessage("");
    const pending = itemsRef.current.map(({ id, file }) => ({
      id,
      file,
      status: "ready" as const,
    }));
    setItems(pending);
    const names = new Set<string>();
    let total = 0;
    const update = (id: number, value: Partial<Item>) => {
      if (mounted.current && revision.current === version)
        setItems((old) =>
          old.map((i) => (i.id === id ? { ...i, ...value } : i)),
        );
    };
    try {
      for (const item of pending) {
        if (revision.current !== version) break;
        update(item.id, { status: "running" });
        try {
          if (item.file.size > 64 * 1024 * 1024)
            throw Error(tx("app.fileLimit"));
          const input = toBase64(await item.file.arrayBuffer());
          if (revision.current !== version) break;
          const response = await execute(
            {
              locale,
              tool: tool.id,
              op:
                tool.id === "image-icon"
                  ? "generate"
                  : tool.id === "image-compress"
                    ? "compress"
                    : "convert",
              input: "",
              secondary: "",
              options: { ...options },
              bytes: input,
            },
            item.file,
          );
          if (revision.current !== version) break;
          if (!response.ok || !response.output)
            throw Error(response.error?.message || tx("app.processingFailed"));
          const blob = binaryBlob(response.output);
          total += blob.size;
          if (total > MAX_OUTPUT) {
            total -= blob.size;
            throw Error(tx("app.imageBatchOutputLimit"));
          }
          const extension = response.output.fileName?.split(".").pop() || "png";
          const { binary, ...output } = response.output;
          update(item.id, {
            status: "done",
            output,
            blob,
            name: outputName(item.file.name, extension, names),
            warnings: response.warnings,
          });
        } catch (error) {
          if (revision.current === version)
            update(item.id, {
              status: "error",
              error: error instanceof Error ? error.message : String(error),
            });
        }
        // Give rendering, cancellation and the next file selection a turn.
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    } finally {
      if (mounted.current && revision.current === version) setBusy(false);
    }
  };
  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key === "Enter" &&
        !document.querySelector("#app-settings[open]")
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        void runRef.current();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);
  const cancelBatch = () => {
    revision.current++;
    cancel();
    setBusy(false);
    setItems((old) =>
      old.map((i) =>
        i.status === "running" || i.status === "ready"
          ? { ...i, status: "canceled" }
          : i,
      ),
    );
  };
  const sample = () => {
    if (busy) return;
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 384;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#276c53";
    context.fillRect(32, 32, 448, 320);
    context.fillStyle = "#d6f4e0";
    context.font = "bold 48px system-ui";
    context.fillText("kittray", 90, 205);
    canvas.toBlob((blob) => {
      if (blob && mounted.current) {
        setItems([
          {
            id: ++sequence,
            file: new File([blob], "sample.png", { type: "image/png" }),
            status: "ready",
          },
        ]);
        setSelected(sequence);
        setMessage("");
      }
    });
  };
  const exportAll = async () => {
    if (!done.length || exporting) return;
    setExporting(true);
    setMessage("");
    try {
      const files: Record<string, Uint8Array> = {};
      for (const item of done)
        files[item.name!] = new Uint8Array(await item.blob!.arrayBuffer());
      const report = {
        total: items.length,
        succeeded: done.length,
        failed: items.filter((i) => i.status === "error").length,
        files: items.map((i) => ({
          input: i.file.name,
          output: i.name,
          status: i.status,
          error: i.error,
          data: i.output?.data,
          warnings: i.warnings,
        })),
      };
      files["report.json"] = new TextEncoder().encode(
        JSON.stringify(report, null, 2),
      );
      const data = await new Promise<Uint8Array>((resolve, reject) =>
        zip(files, { level: 0 }, (error, data) =>
          error ? reject(error) : resolve(data),
        ),
      );
      await saveBlob(
        new Blob([data as Uint8Array<ArrayBuffer>], {
          type: "application/zip",
        }),
        "kittray-images.zip",
      );
    } catch (error) {
      setMessage(String(error));
    } finally {
      if (mounted.current) setExporting(false);
    }
  };
  const format = tool.id === "image-icon" ? "ico" : String(options.format);
  const fields = tool.options.filter((field) => {
    if (field.id === "quality" && format !== "jpeg") return false;
    if (field.id === "compression" && format !== "png") return false;
    if (
      field.id === "background" &&
      !(
        format === "jpeg" ||
        format === "bmp" ||
        (format === "ico" && !options.transparent)
      )
    )
      return false;
    return true;
  });
  const advanced = (field: Field) =>
    ["animation", "metadata", "width", "height", "keepAspect"].includes(
      field.id,
    );
  const renderField = (field: Field) => (
    <label
      key={field.id}
      className={field.type === "checkbox" ? "checkbox-field" : "option-field"}
    >
      {field.type === "checkbox" ? (
        <>
          <input
            type="checkbox"
            disabled={busy}
            checked={Boolean(options[field.id])}
            onChange={(e) => updateOptions(field.id, e.target.checked)}
          />
          <span>{field.label}</span>
        </>
      ) : (
        <>
          <span>{field.label}</span>
          {field.type === "select" ? (
            <select
              aria-label={field.label}
              disabled={busy || (field.id === "metadata" && format === "bmp")}
              value={String(options[field.id])}
              onChange={(e) => updateOptions(field.id, e.target.value)}
            >
              {field.choices?.map((choice) => (
                <option key={choice.value} value={choice.value}>
                  {choice.label}
                </option>
              ))}
            </select>
          ) : (
            <input
              aria-label={field.label}
              disabled={busy}
              type={field.type}
              value={String(options[field.id])}
              min={field.type === "number" ? 0 : undefined}
              onChange={(e) =>
                updateOptions(
                  field.id,
                  field.type === "number"
                    ? Number(e.target.value)
                    : e.target.value,
                )
              }
            />
          )}
        </>
      )}
    </label>
  );
  const data = active?.output?.data as Record<string, unknown> | undefined;
  return (
    <div className="image-workbench">
      <div className="image-options options-panel">
        {fields.filter((field) => !advanced(field)).map(renderField)}
      </div>
      <details className="image-advanced">
        <summary>{tx("app.imageAdvanced")}</summary>
        <div className="image-options options-panel">
          {fields.filter(advanced).map(renderField)}
        </div>
      </details>
      <div
        className="image-dropzone"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          addFiles(Array.from(e.dataTransfer.files));
        }}
      >
        <ImagePlus size={27} />
        <div>
          <strong>{tx("app.imageDropTitle")}</strong>
          <p>{tx("app.imageDropDescription")}</p>
        </div>
        <button
          className="secondary-button"
          disabled={busy}
          onClick={() => upload.current?.click()}
        >
          <Upload size={15} />
          {tx("app.importFile")}
        </button>
        <button className="secondary-button" disabled={busy} onClick={sample}>
          {tx("app.example")}
        </button>
        <input
          ref={upload}
          data-testid="image-files"
          type="file"
          multiple
          hidden
          accept=".png,.jpg,.jpeg,.webp,.bmp,.gif,.ico,image/png,image/jpeg,image/webp,image/bmp,image/gif,image/x-icon"
          onChange={(e) => {
            addFiles(Array.from(e.target.files || []));
            e.target.value = "";
          }}
        />
      </div>
      <div className="image-batch-toolbar">
        <span role="status">
          {tx("app.imageBatchSummary", {
            done: done.length,
            total: items.length,
          })}
          {done.length > 0 && (
            <CheckCircle2 className="success-text" size={15} />
          )}
        </span>
        <div>
          <button
            className="secondary-button"
            disabled={busy || !items.length}
            onClick={() => {
              setItems([]);
              setSelected(undefined);
              setMessage("");
            }}
          >
            <Trash2 size={14} />
            {tx("app.clear")}
          </button>
          <button
            className="secondary-button"
            disabled={busy || !done.length || exporting}
            onClick={() => void exportAll()}
          >
            {exporting ? (
              <LoaderCircle className="spin" size={14} />
            ) : (
              <Download size={14} />
            )}{" "}
            {tx("app.imageDownloadZip")}
          </button>
          {busy ? (
            <button className="run-button cancel" onClick={cancelBatch}>
              <X size={15} />
              {tx("app.cancel")}
            </button>
          ) : (
            <button
              className="run-button"
              disabled={!items.length}
              aria-label={tx("app.run")}
              onClick={() => void run()}
            >
              <Play size={15} />
              {tx("app.run")}
            </button>
          )}
        </div>
      </div>
      {message && (
        <div role="alert" className="image-message">
          <AlertCircle size={16} />
          {message}
        </div>
      )}
      {items.length > 0 ? (
        <div className="image-batch-grid">
          <section
            className="image-file-list"
            aria-label={tx("app.imageFiles")}
          >
            {items.map((item) => (
              <div
                className={`image-file ${item.id === active?.id ? "active" : ""}`}
                key={item.id}
              >
                <button
                  className="image-file-select"
                  onClick={() => setSelected(item.id)}
                >
                  <span className="image-file-name">
                    {item.file.name}
                    <small>
                      {bytesLabel(item.file.size)}
                      {item.blob && ` → ${bytesLabel(item.blob.size)}`}
                    </small>
                  </span>
                  <span className={`image-file-status status-${item.status}`}>
                    {item.status === "running" ? (
                      <LoaderCircle className="spin" size={14} />
                    ) : (
                      tx(`app.imageStatus.${item.status}`)
                    )}
                  </span>
                </button>
                <button
                  className="icon-button"
                  disabled={busy}
                  aria-label={tx("app.imageRemove", { name: item.file.name })}
                  onClick={() =>
                    setItems((old) => old.filter((i) => i.id !== item.id))
                  }
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </section>
          <section className="image-detail" aria-label={tx("app.result")}>
            <div className="image-comparison">
              <figure>
                <figcaption>{tx("app.imageOriginal")}</figcaption>
                <img
                  src={originalUrl || undefined}
                  alt={tx("app.imageOriginal")}
                />
              </figure>
              <figure>
                <figcaption>{tx("app.result")}</figcaption>
                {resultUrl ? (
                  <img src={resultUrl} alt={tx("app.generatedResult")} />
                ) : (
                  <div className="image-result-placeholder">
                    {active?.status === "running" ? (
                      <LoaderCircle className="spin" size={28} />
                    ) : (
                      <ImagePlus size={28} />
                    )}
                  </div>
                )}
              </figure>
            </div>
            {active?.status === "error" && (
              <div role="alert" className="image-message">
                <AlertCircle size={16} />
                {translateDiagnostic(locale, active.error || "")}
              </div>
            )}
            {active?.warnings?.map((warning, i) => (
              <p className="image-warning" key={i}>
                <Info size={14} />
                {translateDiagnostic(locale, warning)}
              </p>
            ))}
            {active?.output && (
              <>
                <div className="image-result-meta">
                  <span>
                    {String(data?.width)} × {String(data?.height)}
                  </span>
                  <span>{String(data?.format).toUpperCase()}</span>
                  <span>{bytesLabel(active.blob!.size)}</span>
                  <span>
                    {tx("app.imageSizeChange", {
                      value: (
                        (active.blob!.size / Math.max(1, active.file.size) -
                          1) *
                        100
                      ).toFixed(1),
                    })}
                  </span>
                </div>
                <button
                  className="secondary-button"
                  onClick={() =>
                    void saveBlob(active.blob!, active.name!).catch((error) =>
                      setMessage(String(error)),
                    )
                  }
                >
                  <Download size={14} />
                  {tx("app.export")}
                </button>
              </>
            )}
          </section>
        </div>
      ) : (
        <div className="image-empty">
          <ImagePlus size={38} />
          <p>{tx("app.imageEmpty")}</p>
        </div>
      )}
      <p className="tool-hint">
        <Info size={15} />
        {tx("app.imageLimits")}
      </p>
      <p className="tool-hint">
        <Info size={15} />
        {format === "webp"
          ? tx("app.imageWebpLossless")
          : format === "ico"
            ? tx("app.imageIconHint")
            : tx("app.imageMetadataHint")}
      </p>
    </div>
  );
}
