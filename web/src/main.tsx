import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Search,
  Command,
  Star,
  Clock,
  Braces,
  Binary,
  ShieldCheck,
  Text,
  Sparkles,
  ScanLine,
  Globe,
  ArrowLeftRight,
  FileText,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Upload,
  Play,
  Check,
  X,
  Settings2,
  Grid2X2,
  Plus,
  RotateCcw,
  Terminal,
  PanelLeftClose,
  PanelLeft,
  LoaderCircle,
  Trash2,
  Info,
  Code2,
  Eye,
  Heart,
  FolderOpen,
  Keyboard,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import rawCatalog from "../../catalog.json";
import {
  execute,
  cancel,
  toBase64,
  binaryBlob,
  desktop,
  type Output,
  type Response,
} from "./runtime";
import "./styles.css";
import { localizedCatalog } from "../../shared/i18n/catalog";
import { locales } from "../../shared/i18n";
import { useLocale } from "./i18n";
import { useTheme } from "./preferences";
import { SettingsDialog } from "./components/SettingsDialog";
import { ImageWorkbench } from "./components/ImageWorkbench";
import { PdfWorkbench } from "./components/PdfWorkbench";
import { isBatchImageTool, isPdfTool } from "./runtime";
import { translateDiagnostic } from "../../shared/i18n/diagnostics";
import packageInfo from "../../package.json";
type Field = {
  id: string;
  label: string;
  type: string;
  default: unknown;
  choices?: {
    value: string;
    label: string;
  }[];
  whenOps?: string[];
};
type Tool = {
  id: string;
  category: string;
  name: string;
  description: string;
  operations: {
    id: string;
    label: string;
  }[];
  sample: string;
  options: Field[];
  secondary: string | null;
  inputKind: string;
  keywords: string;
  searchText: string;
};
type Category = {
  id: string;
  name: string;
  icon: string;
  description: string;
};
const sourceCatalog = rawCatalog as unknown as {
  categories: Category[];
  tools: Tool[];
};
const icons: Record<string, React.ElementType> = {
  Clock,
  Braces,
  Binary,
  ShieldCheck,
  Text,
  Sparkles,
  ScanLine,
  Globe,
  ArrowLeftRight,
  FileText,
};
const categoryMap = new Map(sourceCatalog.categories.map((c) => [c.id, c]));
const toolMap = new Map(sourceCatalog.tools.map((t) => [t.id, t]));
function stored<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
function route() {
  const id = location.hash.replace("#/tools/", "");
  return toolMap.has(id) ? id : "home";
}
function iconFor(category: string) {
  return icons[categoryMap.get(category)?.icon || "Braces"] || Braces;
}
function defaults(t: Tool) {
  const options = Object.fromEntries(t.options.map((f) => [f.id, f.default]));
  if ("timezone" in options)
    options.timezone =
      Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  return options;
}
function App() {
  const { locale, setLocale, t: tx } = useLocale();
  const catalog = useMemo(
    () => localizedCatalog(locale) as unknown as typeof sourceCatalog,
    [locale],
  );
  const categoryMap = new Map(catalog.categories.map((c) => [c.id, c]));
  const toolMap = new Map(catalog.tools.map((t) => [t.id, t]));
  const [current, setCurrent] = useState(route);
  const [collection, setCollection] = useState("all");
  const [query, setQuery] = useState("");
  const [theme, setTheme] = useTheme();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [favorites, setFavorites] = useState<string[]>(
    stored("favorites", ["json", "base64", "timestamp", "hash"]),
  );
  const [recent, setRecent] = useState<string[]>(stored("recent", []));
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [sidebar, setSidebar] = useState(true);
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  const [toast, setToast] = useState("");
  const [operation, setOperation] = useState("");
  const [input, setInput] = useState("");
  const [secondary, setSecondary] = useState("");
  const [options, setOptions] = useState<Record<string, unknown>>({});
  const [file, setFile] = useState<File>();
  const [filePreview, setFilePreview] = useState("");
  const [result, setResult] = useState<Response>();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [view, setView] = useState("preview");
  const [copied, setCopied] = useState(false);
  const drafts = useRef(
    new Map<
      string,
      {
        input: string;
        secondary: string;
        operation: string;
        options: Record<string, unknown>;
      }
    >(),
  );
  const version = useRef(0);
  const upload = useRef<HTMLInputElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const tool = toolMap.get(current);
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const notify = (s: string) => {
    setToast(s);
    window.setTimeout(() => setToast(""), 2500);
  };
  useEffect(() => {
    if (!file) {
      setFilePreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setFilePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    save("favorites", favorites);
  }, [favorites]);
  useEffect(() => {
    save("recent", recent);
  }, [recent]);
  useEffect(() => {
    const f = () => {
      setCurrent(route());
      setQuery("");
    };
    addEventListener("hashchange", f);
    return () => removeEventListener("hashchange", f);
  }, []);
  useEffect(() => {
    window.scrollTo({ top: 0 });
    cancel();
    version.current++;
    setBusy(false);
    setResult(undefined);
    setFile(undefined);
    setView("preview");
    if (tool) {
      const d = drafts.current.get(tool.id);
      setOperation(d?.operation || tool.operations[0].id);
      setInput(d?.input || "");
      setSecondary(d?.secondary || "");
      setOptions(d?.options || defaults(tool));
      setRecent((prev) =>
        [tool.id, ...prev.filter((x) => x !== tool.id)].slice(0, 12),
      );
    }
  }, [current]);
  useEffect(() => {
    if (tool)
      drafts.current.set(tool.id, { input, secondary, operation, options });
  }, [input, secondary, operation, options]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector("#app-settings[open]"))
        return;
      if ((e.metaKey || e.ctrlKey) && e.key === ",") {
        e.preventDefault();
        setPalette(false);
        setHelp(false);
        setSettingsOpen(true);
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      }
      if (e.key === "Escape") {
        setPalette(false);
        setHelp(false);
      }
    };
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  }, []);
  useEffect(() => {
    if (palette) setTimeout(() => search.current?.focus(), 30);
  }, [palette]);
  const select = (id: string) => {
    setPalette(false);
    setQuery("");
    setCollection("all");
    if (location.hash === `#/tools/${id}`) {
      setCurrent(id);
    } else location.hash = `/tools/${id}`;
  };
  const home = (group = "all") => {
    cancel();
    setBusy(false);
    location.hash = "/";
    setCurrent("home");
    setCollection(group);
    setQuery("");
  };
  const favorite = (id: string) =>
    setFavorites((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  const invalidate = () => {
    version.current++;
    if (busy) {
      cancel();
      setBusy(false);
    }
    setResult(undefined);
  };
  const sample = async () => {
    if (!tool) return;
    invalidate();
    if (tool.inputKind === "image") {
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 384;
      const c = canvas.getContext("2d")!;
      const g = c.createLinearGradient(0, 0, 512, 384);
      g.addColorStop(0, "#255f5b");
      g.addColorStop(1, "#111820");
      c.fillStyle = g;
      c.fillRect(0, 0, 512, 384);
      c.fillStyle = "#bde9c9";
      c.font = "bold 48px system-ui";
      c.fillText("kittray", 58, 190);
      c.font = "20px system-ui";
      c.fillText("Create. Convert. Simplify.", 58, 230);
      if (tool.id === "qr-read") {
        const res = await execute({
          locale,
          tool: "qr",
          op: "text",
          input: "Hello from kittray",
          secondary: "",
          options: { format: "png" },
          now: new Date().toISOString(),
        });
        if (res.ok && res.output?.binary) {
          const f = new File([binaryBlob(res.output)], "sample-qr.png", {
            type: "image/png",
          });
          await loadFile(f);
        }
      } else {
        const blob = await new Promise<Blob>((resolve) =>
          canvas.toBlob((b) => resolve(b!)),
        );
        await loadFile(new File([blob], "sample.png", { type: "image/png" }));
      }
      return;
    }
    let sampleInput = tool.sample;
    if (tool.id === "data-convert") {
      sampleInput =
        (
          {
            json:
              options.to === "csv"
                ? '[{"name":"Alice","age":30},{"name":"Bob","age":25}]'
                : '{"name":"kittray","version":1}',
            yaml: "name: kittray\nversion: 1",
            toml: 'name = "kittray"\nversion = 1',
            csv: "name,age\nAlice,30\nBob,25",
          } as Record<string, string>
        )[String(options.from)] || tool.sample;
    }
    if (tool.id === "barcode" && options.type === "ean13")
      sampleInput = "5901234123457";
    if (operation === "decode") {
      sampleInput =
        (
          {
            base64: "SGVsbG8sIOS4lueVjA==",
            hex: "48 65 6c 6c 6f",
            unicode: "\\u4f60\\u597d",
            "url-codec": "hello%20world%20%2F%20%E4%BD%A0%E5%A5%BD",
            "html-entity": "&lt;div&gt;Hello &amp; world&lt;/div&gt;",
          } as Record<string, string>
        )[tool.id] || sampleInput;
    }
    if (tool.id === "timestamp" && operation === "to-unix")
      sampleInput = "2026-11-28T12:00:00Z";
    setInput(sampleInput);
    setSecondary(
      tool.id === "qr" ? "kittray-example-password" : tool.secondary || "",
    );
    setFile(undefined);
  };
  const loadFile = async (f: File) => {
    invalidate();
    if (f.size > 64 * 1024 * 1024 && tool?.id !== "hash") {
      notify(tx("app.fileLimit"));
      return;
    }
    setFile(f);
    if (
      tool?.inputKind === "image" ||
      (tool?.inputKind === "bytes" && operation !== "decode")
    ) {
      setInput("");
    } else {
      try {
        setInput(
          new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
            await f.arrayBuffer(),
          ),
        );
      } catch {
        setFile(undefined);
        notify(tx("app.invalidUtf8"));
      }
    }
  };
  const run = async () => {
    if (!tool || busy) return;
    const id = ++version.current;
    setBusy(true);
    setResult(undefined);
    setProgress(0);
    const start = performance.now();
    try {
      const opts = { ...options };
      if (tool.id === "cron" && !opts.start) delete opts.start;
      let bytes: string | undefined;
      if (
        file &&
        tool.id !== "hash" &&
        (tool.inputKind === "image" ||
          (tool.inputKind === "bytes" && operation !== "decode"))
      )
        bytes = toBase64(await file.arrayBuffer());
      const response = await execute(
        {
          locale,
          tool: tool.id,
          op: operation || tool.operations[0].id,
          input,
          secondary,
          options: opts,
          bytes,
          now: new Date().toISOString(),
        },
        file,
        setProgress,
      );
      if (id === version.current) {
        setResult(response);
        setDuration(performance.now() - start);
        setView(
          response.output?.html || response.output?.binary ? "preview" : "text",
        );
      }
    } catch (e) {
      if (id === version.current)
        setResult({
          ok: false,
          error: { code: "RUNTIME_ERROR", message: String(e) },
          warnings: [],
        });
    } finally {
      if (id === version.current) setBusy(false);
    }
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        if (tool && (isBatchImageTool(tool.id) || isPdfTool(tool.id))) return;
        if (e.defaultPrevented || document.querySelector("#app-settings[open]"))
          return;
        e.preventDefault();
        void run();
      }
    };
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  }, [tool, input, secondary, options, operation, busy, file]);
  const copy = async () => {
    if (!result?.output) return;
    try {
      if (desktop) {
        const { invoke } = await import("@tauri-apps/api/core");
        await invoke("copy_text", { text: result.output.text });
      } else {
        await navigator.clipboard.writeText(result.output.text);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      notify(tx("app.clipboardFailed"));
    }
  };
  const download = async () => {
    const o = result?.output;
    if (!o) return;
    if (desktop) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const saved = await invoke("save_output", {
          name:
            o.fileName ||
            `${tool?.id || "result"}.${tool?.id === "markdown" ? "html" : tool?.id === "json" ? "json" : "txt"}`,
          text: o.text,
          binary: o.binary || null,
        });
        if (saved) notify(tx("app.saved"));
      } catch (e) {
        notify(tx("app.saveFailed") + String(e));
      }
      return;
    }
    const blob = o.binary
      ? binaryBlob(o)
      : new Blob([o.text], { type: o.mediaType || "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download =
      o.fileName ||
      `${tool?.id || "result"}.${tool?.id === "markdown" ? "html" : tool?.id === "json" ? "json" : "txt"}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const normalizeSearch = (value: string) =>
    value
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[\s_-]+/g, "");
  const filter = (tool: Tool) =>
    normalizeSearch(tool.searchText).includes(normalizeSearch(query));
  const visible = catalog.tools.filter(
    (t) =>
      filter(t) &&
      (collection === "all" ||
        (collection === "favorites" && favorites.includes(t.id)) ||
        (collection === "recent" && recent.includes(t.id)) ||
        t.category === collection),
  );
  const out = result?.output;
  const category = tool && categoryMap.get(tool.category);
  const Icon = tool ? iconFor(tool.category) : Grid2X2;
  return (
    <div className={`app ${sidebar ? "" : "no-sidebar"}`}>
      <aside className="sidebar">
        <button className="brand" onClick={() => home()}>
          <span className="brand-mark">
            <Braces size={23} />
          </span>
          <span>
            kittray<span className="brand-period">.</span>
            <small>{tx("app.brandTagline")}</small>
          </span>
        </button>
        <button className="search-launch" onClick={() => setPalette(true)}>
          <Search size={16} />
          <span>{tx("app.search")}</span>
          <kbd>⌘ K</kbd>
        </button>
        <nav aria-label={tx("app.navigation")}>
          <div className="nav-main">
            <button
              className={
                current === "home" && collection === "all" ? "selected" : ""
              }
              onClick={() => home()}
            >
              <Grid2X2 size={17} />
              {tx("app.allTools")}
              <span>{catalog.tools.length}</span>
            </button>
            <button
              className={
                current === "home" && collection === "favorites"
                  ? "selected"
                  : ""
              }
              onClick={() => home("favorites")}
            >
              <Star size={17} />
              {tx("app.favorites")}
              <span>{favorites.length}</span>
            </button>
            <button
              className={
                current === "home" && collection === "recent" ? "selected" : ""
              }
              onClick={() => home("recent")}
            >
              <Clock size={17} />
              {tx("app.recent")}
            </button>
          </div>
          <div className="nav-caption">
            {tx("app.categories")}
            <span>{sourceCatalog.categories.length}</span>
          </div>
          {catalog.categories.map((c) => {
            const C = icons[c.icon];
            const expanded = !collapsed.includes(c.id);
            return (
              <section className="nav-group" key={c.id}>
                <button
                  className={`category-toggle ${category?.id === c.id ? "active-group" : ""}`}
                  onClick={() =>
                    setCollapsed((p) =>
                      p.includes(c.id)
                        ? p.filter((x) => x !== c.id)
                        : [...p, c.id],
                    )
                  }
                >
                  <C size={16} />
                  <span>{c.name}</span>
                  {expanded ? (
                    <ChevronDown size={13} />
                  ) : (
                    <ChevronRight size={13} />
                  )}
                </button>
                {expanded && (
                  <div className="tool-links">
                    {catalog.tools
                      .filter((t) => t.category === c.id)
                      .map((t) => (
                        <button
                          key={t.id}
                          className={current === t.id ? "active" : ""}
                          onClick={() => select(t.id)}
                        >
                          <span className="nav-dot" />
                          {t.name}
                          {favorites.includes(t.id) && <Star size={11} />}
                        </button>
                      ))}
                  </div>
                )}
              </section>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <span className="local-dot" />
          {tx("app.localProcessing")}
          <span className="version">v{packageInfo.version}</span>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              className="icon-button"
              aria-label={tx("app.toggleSidebar")}
              onClick={() => setSidebar(!sidebar)}
            >
              {sidebar ? <PanelLeftClose size={18} /> : <PanelLeft size={18} />}
            </button>
            <span>{tx("app.workbench")}</span>
            {tool && (
              <>
                <ChevronRight size={14} />
                <span>{category?.name}</span>
                <ChevronRight size={14} />
                <strong>{tool.name}</strong>
              </>
            )}
          </div>
          <div className="top-actions">
            <span className="runtime-label">
              <span />
              {desktop ? tx("app.native") : "Rust + WebAssembly"}
            </span>
            <button
              className="icon-button"
              aria-label={tx("app.shortcuts")}
              onClick={() => setHelp(true)}
            >
              <Keyboard size={18} />
            </button>
            <button
              className="icon-button"
              aria-label={tx("app.settings")}
              title={tx("app.settings")}
              aria-haspopup="dialog"
              aria-controls="app-settings"
              onClick={() => setSettingsOpen(true)}
            >
              <Settings2 size={18} />
            </button>
          </div>
        </header>
        {!tool ? (
          <div className="home-content">
            <div className="home-intro">
              <div>
                <div className="eyebrow">
                  <span /> {tx("app.flow")}
                </div>
                <h1>
                  {tx("app.heroLead")}
                  <span>{tx("app.heroAccent")}</span>
                </h1>
                <p>
                  {tx("app.heroIntro")}
                  <br />
                  {tx("app.heroPrivacy")}
                </p>
              </div>
              <div className="hero-art" aria-hidden="true">
                <div className="art-orbit orbit-one" />
                <div className="art-orbit orbit-two" />
                <div className="art-tile tile-a">
                  <Braces size={39} />
                </div>
                <div className="art-tile tile-b">
                  <Binary size={28} />
                </div>
                <div className="art-tile tile-c">
                  <ScanLine size={28} />
                </div>
                <span className="art-plus">+</span>
                <span className="art-code">&lt;/&gt;</span>
              </div>
            </div>
            <div className="quick-strip">
              <span>
                <ShieldCheck size={17} />
                {tx("app.localFirst")}
              </span>
              <span>
                <Globe size={17} />
                {tx("app.offline")}
              </span>
              <span>
                <Terminal size={17} />
                {tx("app.platforms")}
              </span>
              <span className="strip-total">{tx("app.catalogSummary")}</span>
            </div>
            <div className="catalog-heading">
              <div>
                <h2>
                  {collection === "favorites"
                    ? tx("app.favorites")
                    : collection === "recent"
                      ? tx("app.recent")
                      : categoryMap.get(collection)?.name || tx("app.explore")}
                </h2>
                <span>{tx("app.toolCount", { count: visible.length })}</span>
              </div>
              <div className="catalog-search">
                <Search size={16} />
                <input
                  aria-label={tx("app.filterTools")}
                  placeholder={tx("app.searchPlaceholder")}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {query && (
                  <button
                    className="icon-button"
                    aria-label={tx("app.clearSearch")}
                    onClick={() => setQuery("")}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>
            <div className="category-chips">
              <button
                className={collection === "all" ? "active" : ""}
                onClick={() => setCollection("all")}
              >
                {tx("app.all")}
              </button>
              <button
                className={collection === "favorites" ? "active" : ""}
                onClick={() => setCollection("favorites")}
              >
                <Star size={14} />
                {tx("app.favorites")}
              </button>
              {catalog.categories.map((c) => (
                <button
                  key={c.id}
                  className={collection === c.id ? "active" : ""}
                  onClick={() => setCollection(c.id)}
                >
                  {c.name}
                </button>
              ))}
            </div>
            {visible.length === 0 ? (
              <div className="empty-state">
                <Search size={28} />
                <h3>{tx("app.emptyTitle")}</h3>
                <p>
                  {query ? tx("app.emptySearch") : tx("app.emptyFavorites")}
                </p>
              </div>
            ) : (
              <div className="tool-grid">
                {visible.map((t) => {
                  const T = iconFor(t.category);
                  return (
                    <article className="tool-card" key={t.id}>
                      <button
                        className={`favorite-button ${favorites.includes(t.id) ? "saved" : ""}`}
                        aria-label={tx(
                          favorites.includes(t.id)
                            ? "app.unfavorite"
                            : "app.favorite",
                          { name: t.name },
                        )}
                        onClick={() => favorite(t.id)}
                      >
                        <Star
                          size={16}
                          fill={
                            favorites.includes(t.id) ? "currentColor" : "none"
                          }
                        />
                      </button>
                      <button
                        className="tool-card-main"
                        onClick={() => select(t.id)}
                      >
                        <span className={`tool-icon tone-${t.category}`}>
                          <T size={23} />
                        </span>
                        <h3>{t.name}</h3>
                        <p>{t.description}</p>
                        <div className="tool-card-foot">
                          <span>{categoryMap.get(t.category)?.name}</span>
                          <span className="operation-count">
                            {tx(
                              t.operations.length === 1
                                ? "app.operationOne"
                                : "app.operationOther",
                              { count: t.operations.length },
                            )}{" "}
                            <ChevronRight size={13} />
                          </span>
                        </div>
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
            <footer className="home-footer">
              <span>{tx("app.footer")}</span>
              <span>
                {tx("app.crafted")} <span className="footer-dot">·</span>{" "}
                kittray v{packageInfo.version}
              </span>
            </footer>
          </div>
        ) : (
          <div className="workspace">
            <div className="tool-heading">
              <span className={`tool-icon large tone-${tool.category}`}>
                <Icon size={26} />
              </span>
              <div>
                <h1>{tool.name}</h1>
                <p>{tool.description}</p>
              </div>
              <button
                className={`heading-star icon-button ${favorites.includes(tool.id) ? "saved" : ""}`}
                aria-label={tx("app.toggleFavorite")}
                onClick={() => favorite(tool.id)}
              >
                <Star
                  size={20}
                  fill={favorites.includes(tool.id) ? "currentColor" : "none"}
                />
              </button>
            </div>
            <div className="operation-tabs" role="tablist">
              {tool.operations.map((o) => (
                <button
                  role="tab"
                  aria-selected={operation === o.id}
                  key={o.id}
                  className={operation === o.id ? "active" : ""}
                  onClick={() => {
                    invalidate();
                    setOperation(o.id);
                  }}
                >
                  {o.label}
                </button>
              ))}
            </div>
            {isPdfTool(tool.id) ? (
              <PdfWorkbench
                key={
                  tool.id === "pdf-images" ? `${tool.id}:${operation}` : tool.id
                }
                locale={locale}
                tool={tool}
                operation={operation}
              />
            ) : isBatchImageTool(tool.id) ? (
              <ImageWorkbench key={tool.id} locale={locale} tool={tool} />
            ) : (
              <>
                {tool.id === "markdown" && (
                  <div className="markdown-toolbar">
                    {[
                      [
                        tx("app.markdownHeading"),
                        tx("app.markdownHeadingText"),
                      ],
                      [tx("app.markdownBold"), tx("app.markdownBoldText")],
                      [tx("app.markdownItalic"), tx("app.markdownItalicText")],
                      [tx("app.markdownLink"), tx("app.markdownLinkText")],
                      [tx("app.markdownCode"), "\n```rust\n// code\n```\n"],
                      [tx("app.markdownList"), tx("app.markdownListText")],
                      [tx("app.markdownTable"), tx("app.markdownTableText")],
                    ].map(([label, content]) => (
                      <button
                        key={label}
                        onClick={() => {
                          const e = document.querySelector<HTMLTextAreaElement>(
                            '[data-testid="tool-input"]',
                          );
                          const start = e?.selectionStart ?? input.length;
                          const end = e?.selectionEnd ?? start;
                          invalidate();
                          setInput(
                            input.slice(0, start) + content + input.slice(end),
                          );
                          setTimeout(() => {
                            e?.focus();
                            e?.setSelectionRange(
                              start + content.length,
                              start + content.length,
                            );
                          }, 0);
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                {tool.options.length > 0 && (
                  <div className="options-panel">
                    {tool.options
                      .filter(
                        (f) => !f.whenOps || f.whenOps.includes(operation),
                      )
                      .map((f) => (
                        <label
                          className={
                            f.type === "checkbox"
                              ? "checkbox-field"
                              : "option-field"
                          }
                          key={f.id}
                        >
                          {f.type === "checkbox" ? (
                            <>
                              <input
                                type="checkbox"
                                checked={Boolean(options[f.id])}
                                onChange={(e) => {
                                  invalidate();
                                  setOptions((o) => ({
                                    ...o,
                                    [f.id]: e.target.checked,
                                  }));
                                }}
                              />
                              <span>{f.label}</span>
                            </>
                          ) : (
                            <>
                              <span>{f.label}</span>
                              {f.type === "select" ? (
                                <select
                                  aria-label={f.label}
                                  value={String(options[f.id] ?? "")}
                                  onChange={(e) => {
                                    invalidate();
                                    setOptions((o) => ({
                                      ...o,
                                      [f.id]: e.target.value,
                                    }));
                                  }}
                                >
                                  {f.choices?.map((c) => (
                                    <option key={c.value} value={c.value}>
                                      {c.label}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  aria-label={f.label}
                                  type={f.type}
                                  value={String(options[f.id] ?? "")}
                                  onChange={(e) => {
                                    invalidate();
                                    setOptions((o) => ({
                                      ...o,
                                      [f.id]:
                                        f.type === "number"
                                          ? e.target.value
                                          : e.target.value,
                                    }));
                                  }}
                                />
                              )}
                            </>
                          )}
                        </label>
                      ))}
                  </div>
                )}
                <div
                  className={`editor-grid ${tool.inputKind === "none" ? "generator-layout" : ""}`}
                >
                  <section className="input-panel">
                    <div className="panel-header">
                      <h2>
                        {tool.inputKind === "none"
                          ? tx("app.generationSettings")
                          : tool.inputKind === "image"
                            ? tx("app.inputImage")
                            : tx("app.input")}
                      </h2>
                      <div>
                        <button onClick={() => void sample()}>
                          <Sparkles size={14} />
                          {tx("app.example")}
                        </button>
                        {tool.id === "timestamp" && (
                          <button
                            onClick={() => {
                              invalidate();
                              setInput(
                                operation === "from-unix"
                                  ? (
                                      (BigInt(Date.now()) *
                                        ({
                                          s: 1n,
                                          ms: 1000n,
                                          us: 1000000n,
                                          ns: 1000000000n,
                                        }[String(options.unit)] || 1n)) /
                                      1000n
                                    ).toString()
                                  : new Date().toISOString(),
                              );
                            }}
                          >
                            <Clock size={14} />
                            {tx("app.now")}
                          </button>
                        )}
                        <button
                          onClick={() => {
                            invalidate();
                            setInput("");
                            setSecondary("");
                            setFile(undefined);
                          }}
                        >
                          <Trash2 size={14} />
                          {tx("app.clear")}
                        </button>
                      </div>
                    </div>
                    <div
                      className="input-area"
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const f = e.dataTransfer.files[0];
                        if (f) void loadFile(f);
                      }}
                    >
                      {tool.inputKind === "none" ? (
                        <div className="generator-blank">
                          <Sparkles size={42} />
                          <h3>{tx("app.createTitle")}</h3>
                          <p>
                            {tx("app.createIntro")}
                            <br />
                            {tx("app.createPrivacy")}
                          </p>
                        </div>
                      ) : tool.inputKind === "image" ? (
                        <button
                          className="drop-zone"
                          onClick={() => upload.current?.click()}
                        >
                          <Upload size={32} />
                          <strong>
                            {file ? file.name : tx("app.chooseImage")}
                          </strong>
                          <span>
                            {file
                              ? `${(file.size / 1024).toFixed(1)} KiB`
                              : tx("app.imageLimits")}
                          </span>
                          {file && (
                            <img
                              alt={tx("app.imagePreview")}
                              src={filePreview || undefined}
                            />
                          )}
                        </button>
                      ) : (
                        <textarea
                          data-testid="tool-input"
                          aria-label={tx("app.inputContent")}
                          spellCheck={false}
                          value={input}
                          placeholder={
                            tool.sample || tx("app.inputPlaceholder")
                          }
                          onChange={(e) => {
                            invalidate();
                            setInput(e.target.value);
                            setFile(undefined);
                          }}
                        />
                      )}
                    </div>
                    {tool.secondary !== null && (
                      <div className="secondary-input">
                        <label>
                          {tool.id === "diff"
                            ? tx("app.inputB")
                            : tool.id === "datecalc"
                              ? tx("app.endDate")
                              : tool.id === "url"
                                ? tx("app.queryParameters")
                                : tool.id === "qr"
                                  ? tx("app.wifiPassword")
                                  : tx("app.secondary")}
                        </label>
                        <textarea
                          aria-label={tx("app.secondary")}
                          spellCheck={false}
                          value={secondary}
                          placeholder={
                            tool.id === "qr"
                              ? tx("app.wifiPassword")
                              : tool.secondary || ""
                          }
                          onChange={(e) => {
                            invalidate();
                            setSecondary(e.target.value);
                          }}
                        />
                      </div>
                    )}
                    <div className="input-footer">
                      <button
                        className="subtle-button"
                        onClick={() => upload.current?.click()}
                      >
                        <Upload size={14} />
                        {file ? file.name : tx("app.importFile")}
                      </button>
                      <span>
                        {file
                          ? `${(file.size / 1024).toFixed(1)} KiB`
                          : `${new TextEncoder().encode(input).length.toLocaleString()} bytes`}
                      </span>
                    </div>
                    <input
                      ref={upload}
                      hidden
                      type="file"
                      accept={
                        tool.inputKind === "image" ? "image/*" : undefined
                      }
                      onChange={(e) => {
                        if (e.target.files?.[0])
                          void loadFile(e.target.files[0]);
                        e.target.value = "";
                      }}
                    />
                  </section>
                  <section className="output-panel">
                    <div className="panel-header">
                      <h2>
                        {tx("app.result")}{" "}
                        {result?.ok && (
                          <CheckCircle2 className="success-text" size={14} />
                        )}
                      </h2>
                      <div>
                        {out?.html && (
                          <button
                            onClick={() =>
                              setView(view === "preview" ? "text" : "preview")
                            }
                          >
                            {view === "preview" ? (
                              <Code2 size={14} />
                            ) : (
                              <Eye size={14} />
                            )}
                            <span>
                              {view === "preview"
                                ? tx("app.source")
                                : tx("app.preview")}
                            </span>
                          </button>
                        )}
                        <button
                          disabled={
                            !out ||
                            Boolean(
                              out.binary && out.mediaType?.startsWith("image/"),
                            )
                          }
                          onClick={() => void copy()}
                        >
                          {copied ? <Check size={14} /> : <Copy size={14} />}
                          <span>
                            {copied ? tx("app.copied") : tx("app.copy")}
                          </span>
                        </button>
                        <button disabled={!out} onClick={download}>
                          <Download size={14} />
                          {tx("app.export")}
                        </button>
                      </div>
                    </div>
                    <div className="output-area" aria-live="polite">
                      {busy ? (
                        <div className="empty-result">
                          <LoaderCircle className="spin" size={30} />
                          <h3>{tx("app.processing")}</h3>
                          <p>
                            {file && tool.id === "hash"
                              ? tx("app.hashProgress", { progress })
                              : tx("app.initializing")}
                          </p>
                        </div>
                      ) : result && !result.ok ? (
                        <div className="error-box" role="alert">
                          <AlertCircle size={22} />
                          <div>
                            <strong>{tx("app.processingFailed")}</strong>
                            <p>
                              {translateDiagnostic(
                                locale,
                                result.error?.message || "",
                              )}
                            </p>
                            <code>{result.error?.code}</code>
                          </div>
                        </div>
                      ) : out ? (
                        <>
                          {result?.warnings.map((w) => (
                            <div className="warning-box" key={w}>
                              <Info size={15} />
                              {translateDiagnostic(locale, w)}
                            </div>
                          ))}
                          {out.binary &&
                          out.mediaType?.startsWith("image/") &&
                          view === "preview" ? (
                            <div className="image-result">
                              <img
                                alt={tx("app.generatedResult")}
                                src={`data:${out.mediaType};base64,${out.binary}`}
                              />
                              <p>{out.text}</p>
                              {Boolean(out.data) && (
                                <pre>{JSON.stringify(out.data, null, 2)}</pre>
                              )}
                            </div>
                          ) : out.html && view === "preview" ? (
                            <iframe
                              title={tx("app.resultPreview")}
                              sandbox=""
                              srcDoc={`<!doctype html><html lang="${locales[locale].htmlLang}"><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><style>body{font:15px/1.75 system-ui;margin:24px;color:${theme === "dark" ? "#cbd5df" : "#243340"};overflow-wrap:anywhere}pre,code{font-family:ui-monospace,monospace;white-space:pre-wrap}pre{padding:16px;border-radius:8px;background:${theme === "dark" ? "#171e27" : "#f1f4f7"}}table{border-collapse:collapse;width:100%;font-size:14px}td,th{border:1px solid #68778755;padding:8px;text-align:left}.tree{margin-left:20px;border-left:1px solid #68778755;padding-left:12px}summary{cursor:pointer}.ins{background:#1c825327}.del{background:#b3484727}mark{background:#c3ad4855;color:inherit}.ln{display:inline-block;width:32px;color:#8995a2}a{color:#66bca7}</style>${out.html}`}
                            />
                          ) : (
                            <textarea
                              aria-label={tx("app.outputContent")}
                              readOnly
                              spellCheck={false}
                              value={out.text}
                            />
                          )}
                        </>
                      ) : (
                        <div className="empty-result">
                          <span className="result-symbol">
                            <Braces size={30} />
                          </span>
                          <h3>{tx("app.emptyResult")}</h3>
                          <p>
                            {tx("app.resultIntro")}
                            <br />
                            {tx("app.resultExample")}
                          </p>
                        </div>
                      )}
                    </div>
                    <div className="output-footer">
                      <span>
                        {result?.ok
                          ? `${duration.toFixed(0)} ms · ${new TextEncoder().encode(out?.text || "").length.toLocaleString()} bytes`
                          : tx("app.waiting")}
                      </span>
                      <span>
                        <ShieldCheck size={12} />
                        {tx("app.onDevice")}
                      </span>
                    </div>
                  </section>
                </div>
                <div className="workspace-actions">
                  <div className="execution-note">
                    <Terminal size={16} />
                    <span>
                      CLI:
                      <code>
                        kittray {tool.id} {operation}
                      </code>
                    </span>
                  </div>
                  <div>
                    {out && !out.binary && tool.inputKind !== "none" && (
                      <button
                        className="secondary-button"
                        onClick={() => {
                          invalidate();
                          setInput(out.text);
                          setFile(undefined);
                        }}
                      >
                        <RotateCcw size={14} />
                        {tx("app.useOutput")}
                      </button>
                    )}
                    {busy ? (
                      <button
                        className="run-button cancel"
                        onClick={() => {
                          version.current++;
                          cancel();
                          setBusy(false);
                        }}
                      >
                        <X size={16} />
                        {tx("app.cancel")}
                      </button>
                    ) : (
                      <button
                        className="run-button"
                        aria-label={
                          tool.inputKind === "none"
                            ? tx("app.generate")
                            : tx("app.run")
                        }
                        onClick={() => void run()}
                      >
                        <Play size={15} fill="currentColor" />
                        {tool.inputKind === "none"
                          ? tx("app.generate")
                          : tx("app.run")}
                        <kbd>⌘ ↵</kbd>
                      </button>
                    )}
                  </div>
                </div>
                <div className="tool-hint">
                  <Info size={15} />
                  {tool.id === "jwt"
                    ? tx("app.hintJwt")
                    : tool.id === "calculator"
                      ? tx("app.hintCalculator")
                      : tool.id === "cron"
                        ? tx("app.hintCron")
                        : tool.id === "image-convert"
                          ? tx("app.hintImage")
                          : tool.id === "regex"
                            ? tx("app.hintRegex")
                            : tool.id === "units"
                              ? tx("app.hintUnits")
                              : tx("app.hintDefault")}
                </div>
              </>
            )}
          </div>
        )}
      </div>
      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        locale={locale}
        onLocaleChange={setLocale}
        theme={theme}
        onThemeChange={setTheme}
      />
      {palette && (
        <div className="modal-backdrop" onMouseDown={() => setPalette(false)}>
          <div
            className="command-palette"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="palette-search">
              <Search size={20} />
              <input
                aria-label={tx("app.globalSearch")}
                ref={search}
                placeholder={tx("app.palettePlaceholder")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <kbd>ESC</kbd>
            </div>
            <div className="palette-results">
              {catalog.tools.filter(filter).map((t) => {
                const T = iconFor(t.category);
                return (
                  <button
                    key={t.id}
                    onClick={() => {
                      select(t.id);
                      if (
                        query.toLowerCase().includes("sha") ||
                        query.toLowerCase() === "md5"
                      )
                        setTimeout(
                          () =>
                            setOptions((o) => ({
                              ...o,
                              algorithm: query.toLowerCase().includes("512")
                                ? "sha512"
                                : query.toLowerCase() === "md5"
                                  ? "md5"
                                  : "sha256",
                            })),
                          50,
                        );
                    }}
                  >
                    <T size={18} />
                    <span>
                      {t.name}
                      <small>{categoryMap.get(t.category)?.name}</small>
                    </span>
                    <ChevronRight size={16} />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {help && (
        <div className="modal-backdrop" onMouseDown={() => setHelp(false)}>
          <div className="help-modal" onMouseDown={(e) => e.stopPropagation()}>
            <button
              className="icon-button close"
              aria-label={tx("app.closeHelp")}
              onClick={() => setHelp(false)}
            >
              <X size={19} />
            </button>
            <Keyboard size={28} />
            <h2>{tx("app.helpTitle")}</h2>
            <p>
              <kbd>⌘ / Ctrl K</kbd>
              {tx("app.helpSearch")}
            </p>
            <p>
              <kbd>⌘ / Ctrl Enter</kbd>
              {tx("app.helpRun")}
            </p>
            <p>
              <kbd>⌘ / Ctrl ,</kbd>
              {tx("app.settings")}
            </p>
            <p>
              <kbd>Esc</kbd>
              {tx("app.helpClose")}
            </p>
            <hr />
            <p>{tx("app.helpSummary")}</p>
            <button
              className="secondary-button"
              onClick={() => {
                drafts.current.clear();
                setInput("");
                setSecondary("");
                setResult(undefined);
                setFile(undefined);
                notify(tx("app.draftsCleared"));
                setHelp(false);
              }}
            >
              <Trash2 size={14} />
              {tx("app.clearDrafts")}
            </button>
          </div>
        </div>
      )}
      {toast && (
        <div className="toast">
          <Check size={16} />
          {toast}
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
if (!desktop && import.meta.env.PROD && "serviceWorker" in navigator) {
  addEventListener("load", () => {
    navigator.serviceWorker
      .register(new URL("sw.js", document.baseURI))
      .catch(() => {});
  });
}
