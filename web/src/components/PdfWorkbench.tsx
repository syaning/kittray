import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  FileText,
  Info,
  LoaderCircle,
  Play,
  Upload,
  X,
} from "lucide-react";
import type { Locale } from "../../../shared/i18n";
import { translator } from "../../../shared/i18n/app";
import { translateDiagnostic } from "../../../shared/i18n/diagnostics";
import fixture from "../../../shared/fixtures/pdf.json";
import {
  binaryBlob,
  cancel,
  execute,
  toBase64,
  type Response,
} from "../runtime";
import { saveBlob } from "../files";

type Field = {
  id: string;
  label: string;
  type: string;
  default: unknown;
  whenOps?: string[];
  choices?: { value: string; label: string }[];
};
type Tool = { id: string; options: Field[] };
type Input = { id: number; file: File };
let nextId = 0;
const sizeLabel = (n: number) =>
  n < 1024 * 1024
    ? `${(n / 1024).toFixed(1)} KiB`
    : `${(n / 1024 / 1024).toFixed(2)} MiB`;
function sampleFile(encoded: string, name: string) {
  return new File(
    [Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))],
    name,
    { type: "application/pdf" },
  );
}

export function PdfWorkbench({
  locale,
  tool,
  operation,
}: {
  locale: Locale;
  tool: Tool;
  operation: string;
}) {
  const tx = translator(locale);
  const [inputs, setInputs] = useState<Input[]>([]),
    [selected, setSelected] = useState<number>();
  const [options, setOptions] = useState<Record<string, unknown>>(() =>
    Object.fromEntries(tool.options.map((f) => [f.id, f.default])),
  );
  const [response, setResponse] = useState<Response>(),
    [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false),
    [preview, setPreview] = useState<Blob>(),
    [previewUrl, setPreviewUrl] = useState("");
  const [previewPage, setPreviewPage] = useState(1);
  const upload = useRef<HTMLInputElement>(null),
    revision = useRef(0),
    mounted = useRef(true);
  const imageInput = tool.id === "pdf-images" && operation === "to-pdf";
  const multiInput =
    imageInput || (tool.id === "pdf-pages" && operation === "merge");
  const active = inputs.find((i) => i.id === selected) || inputs[0];
  const output = response?.output;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      revision.current++;
      cancel();
    };
  }, []);
  useEffect(() => {
    revision.current++;
    cancel();
    setBusy(false);
    setResponse(undefined);
    setMessage("");
    setPreview(undefined);
  }, [operation]);
  useEffect(() => {
    if (!preview) {
      setPreviewUrl("");
      return;
    }
    const url = URL.createObjectURL(preview);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [preview]);
  function invalidate() {
    setResponse(undefined);
    setMessage("");
    setPreview(undefined);
  }
  function add(files: File[]) {
    if (busy) return;
    const added = files.map((file) => ({ id: ++nextId, file }));
    if (!multiInput && files.length > 1) {
      setMessage(tx("app.pdfInputOnly"));
      return;
    }
    const next = multiInput ? [...inputs, ...added] : added;
    if (
      next.length > 50 ||
      next.some((i) => i.file.size > 32 * 1024 * 1024) ||
      next.reduce((n, i) => n + i.file.size, 0) > 64 * 1024 * 1024
    ) {
      setMessage(tx("app.pdfFileLimit"));
      return;
    }
    setInputs(next);
    setSelected(multiInput ? (selected ?? added[0]?.id) : added[0]?.id);
    invalidate();
  }
  function change(id: string, value: unknown) {
    if (busy) return;
    setOptions((old) => ({ ...old, [id]: value }));
    invalidate();
  }
  function move(id: number, offset: number) {
    const index = inputs.findIndex((i) => i.id === id),
      target = index + offset;
    if (busy || target < 0 || target >= inputs.length) return;
    const next = [...inputs];
    [next[index], next[target]] = [next[target], next[index]];
    setInputs(next);
    invalidate();
  }
  function stop() {
    revision.current++;
    cancel();
    setBusy(false);
    setMessage(tx("app.pdfCancel"));
  }
  async function run() {
    if (busy) return;
    if (!inputs.length) {
      setMessage(tx("app.pdfNoFiles"));
      return;
    }
    const version = ++revision.current;
    setBusy(true);
    invalidate();
    try {
      const files = [];
      for (const item of multiInput ? inputs : active ? [active] : []) {
        files.push({
          name: item.file.name,
          bytes: toBase64(await item.file.arrayBuffer()),
        });
        if (version !== revision.current) return;
      }
      const result = await execute({
        locale,
        tool: tool.id,
        op: operation,
        input: "",
        secondary: "",
        options: { ...options, files },
      });
      if (!mounted.current || version !== revision.current) return;
      setResponse(result);
      if (result.output?.mediaType?.startsWith("image/"))
        setPreview(binaryBlob(result.output));
    } catch (error) {
      if (version === revision.current)
        setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      if (mounted.current && version === revision.current) setBusy(false);
    }
  }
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
  async function showPreview(result = false) {
    if (busy || (!result && !active)) return;
    const version = ++revision.current;
    setBusy(true);
    setMessage("");
    try {
      if (imageInput && !result) {
        setPreview(active!.file);
        return;
      }
      const bytes = result
        ? output?.binary
        : toBase64(await active!.file.arrayBuffer());
      if (!bytes || version !== revision.current) return;
      const rendered = await execute({
        locale,
        tool: "pdf-images",
        op: "to-images",
        input: "",
        secondary: "",
        bytes,
        options: {
          password:
            result && tool.id === "pdf-security" && operation === "encrypt"
              ? options.newPassword
              : options.password,
          pages: String(previewPage),
          dpi: 72,
          format: "png",
        },
      });
      if (mounted.current && version === revision.current) {
        if (rendered.ok && rendered.output)
          setPreview(binaryBlob(rendered.output));
        else setMessage(rendered.error?.message || tx("app.processingFailed"));
      }
    } catch (error) {
      if (version === revision.current)
        setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      if (mounted.current && version === revision.current) setBusy(false);
    }
  }
  async function example() {
    if (busy) return;
    let files: File[];
    if (imageInput) {
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 200;
      const c = canvas.getContext("2d")!;
      c.fillStyle = "#bee3d1";
      c.fillRect(0, 0, 320, 200);
      c.fillStyle = "#203e35";
      c.font = "bold 34px system-ui";
      c.fillText("kittray PDF", 45, 110);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve),
      );
      if (!blob || !mounted.current) return;
      files = [new File([blob], "sample.png", { type: "image/png" })];
    } else if (tool.id === "pdf-security" && operation === "decrypt")
      files = [sampleFile(fixture.encrypted, "protected.pdf")];
    else
      files =
        tool.id === "pdf-pages" && operation === "merge"
          ? [
              sampleFile(fixture.document, "first.pdf"),
              sampleFile(fixture.document, "second.pdf"),
            ]
          : [sampleFile(fixture.document, "sample.pdf")];
    const next = files.map((file) => ({ id: ++nextId, file }));
    setInputs(next);
    setSelected(next[0].id);
    setPreviewPage(1);
    invalidate();
    if (tool.id === "pdf-security")
      setOptions((old) => ({
        ...old,
        password: operation === "decrypt" ? fixture.password : "",
        newPassword: fixture.password,
      }));
    if (tool.id === "pdf-pages")
      setOptions((old) => ({
        ...old,
        pages: operation === "delete" ? "1" : "all",
      }));
  }
  const fields = tool.options.filter(
    (f) =>
      (!f.whenOps || f.whenOps.includes(operation)) &&
      !(f.id === "quality" && options.format !== "jpeg"),
  );
  const error = message || response?.error?.message;
  return (
    <div
      className="pdf-workbench"
      data-testid="pdf-workbench"
      data-input-kind={imageInput ? "image" : "pdf"}
    >
      {!!fields.length && (
        <div className="options-panel image-options">
          {fields.map((f) => (
            <label className="option-field" key={f.id}>
              <span>{f.label}</span>
              {f.type === "select" ? (
                <select
                  disabled={busy}
                  aria-label={f.label}
                  value={String(options[f.id])}
                  onChange={(e) => change(f.id, e.target.value)}
                >
                  {f.choices?.map((c) => (
                    <option value={c.value} key={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  aria-label={f.label}
                  disabled={busy}
                  type={f.type}
                  value={String(options[f.id])}
                  autoComplete={f.type === "password" ? "off" : undefined}
                  spellCheck={false}
                  min={f.type === "number" ? 0 : undefined}
                  onChange={(e) =>
                    change(
                      f.id,
                      f.type === "number"
                        ? Number(e.target.value)
                        : e.target.value,
                    )
                  }
                />
              )}
            </label>
          ))}
        </div>
      )}
      <div
        className="image-dropzone"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          add(Array.from(e.dataTransfer.files));
        }}
      >
        <FileText size={28} />
        <div>
          <strong>{tx(imageInput ? "app.pdfImageDrop" : "app.pdfDrop")}</strong>
          <p>{tx("app.pdfCount", { count: inputs.length })}</p>
        </div>
        <button
          className="secondary-button"
          disabled={busy}
          onClick={() => upload.current?.click()}
        >
          <Upload size={15} />
          {tx("app.importFile")}
        </button>
        <button
          className="secondary-button"
          disabled={busy}
          onClick={() => void example()}
        >
          {tx("app.example")}
        </button>
        <input
          ref={upload}
          data-testid="pdf-files"
          type="file"
          hidden
          multiple={multiInput}
          accept={
            imageInput
              ? ".png,.jpg,.jpeg,.webp,.bmp,.gif,.ico"
              : ".pdf,application/pdf"
          }
          onChange={(e) => {
            add(Array.from(e.target.files || []));
            e.target.value = "";
          }}
        />
      </div>
      <div className="pdf-input-list" aria-label={tx("app.pdfFiles")}>
        {inputs.map((item, index) => (
          <div
            className={`pdf-input-row ${active?.id === item.id ? "selected" : ""}`}
            key={item.id}
          >
            <button
              className="pdf-file-select"
              onClick={() => {
                setSelected(item.id);
                setPreview(undefined);
              }}
              disabled={busy}
            >
              <span className="pdf-file-name">
                {index + 1}. {item.file.name}
              </span>
              <small>{sizeLabel(item.file.size)}</small>
            </button>
            <button
              className="icon-button"
              aria-label={tx("app.pdfMoveUp", { name: item.file.name })}
              disabled={busy || index === 0}
              onClick={() => move(item.id, -1)}
            >
              <ArrowUp size={15} />
            </button>
            <button
              className="icon-button"
              aria-label={tx("app.pdfMoveDown", { name: item.file.name })}
              disabled={busy || index === inputs.length - 1}
              onClick={() => move(item.id, 1)}
            >
              <ArrowDown size={15} />
            </button>
            <button
              className="icon-button"
              aria-label={tx("app.pdfRemove", { name: item.file.name })}
              disabled={busy}
              onClick={() => {
                setInputs((old) => old.filter((i) => i.id !== item.id));
                invalidate();
              }}
            >
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
      <div className="pdf-actions">
        <span role="status">
          {response?.ok ? (
            <>
              <CheckCircle2 className="success-text" size={16} />
              {tx("app.pdfProcessed")}
            </>
          ) : busy ? (
            <>
              <LoaderCircle className="spin" size={16} />
              {tx("app.processing")}
            </>
          ) : (
            tx("app.pdfSelectionHelp")
          )}
        </span>
        <div>
          <button
            className="secondary-button"
            disabled={busy || !inputs.length}
            onClick={() => {
              setInputs([]);
              setSelected(undefined);
              setOptions(
                Object.fromEntries(tool.options.map((f) => [f.id, f.default])),
              );
              invalidate();
            }}
          >
            {tx("app.clear")}
          </button>
          {busy ? (
            <button className="secondary-button" onClick={stop}>
              {tx("app.cancel")}
            </button>
          ) : (
            <button
              className="run-button"
              disabled={!inputs.length}
              onClick={() => void run()}
            >
              <Play size={15} />
              {tx("app.run")}
            </button>
          )}
        </div>
      </div>
      {error && (
        <p className="image-message" role="alert">
          {translateDiagnostic(locale, error)}
        </p>
      )}
      {response?.warnings.map((warning, index) => (
        <p className="image-warning" key={index}>
          <Info size={16} />
          {translateDiagnostic(locale, warning)}
        </p>
      ))}
      <div className="pdf-result-grid">
        <section className="pdf-result-panel" aria-label={tx("app.result")}>
          <div className="pane-header">
            <h2>{tx("app.result")}</h2>
            <button
              className="secondary-button"
              disabled={!output || busy}
              onClick={() => {
                if (output)
                  void saveBlob(
                    output.binary
                      ? binaryBlob(output)
                      : new Blob([output.text], {
                          type: "text/plain;charset=utf-8",
                        }),
                    output.fileName || "kittray-pdf.txt",
                  ).catch((e) => setMessage(String(e)));
              }}
            >
              <Download size={15} />
              {tx("app.export")}
            </button>
          </div>
          {output ? (
            <>
              <p className="pdf-output-label">
                {output.text && output.binary ? output.text : output.fileName}
              </p>
              {output.binary ? (
                <pre>{JSON.stringify(output.data, null, 2)}</pre>
              ) : (
                <textarea
                  aria-label={tx("app.outputContent")}
                  readOnly
                  value={output.text}
                  spellCheck={false}
                />
              )}
            </>
          ) : (
            <div className="image-empty">
              <FileText size={28} />
              <p>{tx("app.emptyResult")}</p>
            </div>
          )}
        </section>
        <section
          className="pdf-result-panel pdf-preview"
          aria-label={tx("app.resultPreview")}
        >
          <div className="pdf-preview-actions">
            <label className="option-field">
              <span>{tx("app.pdfPreviewPage")}</span>
              <input
                aria-label={tx("app.pdfPreviewPage")}
                type="number"
                value={previewPage}
                min={1}
                max={1000}
                disabled={busy}
                onChange={(e) => setPreviewPage(Number(e.target.value))}
              />
            </label>
            <button
              className="secondary-button"
              disabled={busy || !active}
              onClick={() => void showPreview()}
            >
              {tx("app.pdfPreview")}
            </button>
            {output?.mediaType === "application/pdf" && (
              <button
                className="secondary-button"
                disabled={busy}
                onClick={() => void showPreview(true)}
              >
                {tx("app.pdfPreviewResult")}
              </button>
            )}
          </div>
          {previewUrl ? (
            <img src={previewUrl} alt={tx("app.resultPreview")} />
          ) : (
            <div className="image-empty">
              <FileText size={28} />
              <p>{tx("app.pdfPreviewHint")}</p>
            </div>
          )}
        </section>
      </div>
      <p className="tool-hint">
        <Info size={15} />
        {tx("app.pdfLimits")}
      </p>
      <p className="tool-hint">
        <Info size={15} />
        {tx("app.pdfRewrite")}
      </p>
    </div>
  );
}
