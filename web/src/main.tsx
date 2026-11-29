import React, { useEffect, useRef, useState } from "react";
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
  Sun,
  Moon,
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

type Field = {
  id: string;
  label: string;
  type: string;
  default: unknown;
  choices?: { value: string; label: string }[];
  whenOps?: string[];
};
type Tool = {
  id: string;
  category: string;
  name: string;
  description: string;
  operations: { id: string; label: string }[];
  sample: string;
  options: Field[];
  secondary: string | null;
  inputKind: string;
  keywords: string;
};
type Category = { id: string; name: string; icon: string; description: string };
const catalog = rawCatalog as unknown as {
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
const categoryMap = new Map(catalog.categories.map((c) => [c.id, c]));
const toolMap = new Map(catalog.tools.map((t) => [t.id, t]));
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
  const [current, setCurrent] = useState(route);
  const [collection, setCollection] = useState("all");
  const [query, setQuery] = useState("");
  const [theme, setTheme] = useState(stored("theme", "dark"));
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
    document.documentElement.dataset.theme = theme;
    save("theme", theme);
  }, [theme]);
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
    setSecondary(tool.secondary || "");
    setFile(undefined);
  };
  const loadFile = async (f: File) => {
    invalidate();
    if (f.size > 64 * 1024 * 1024 && tool?.id !== "hash") {
      notify("此工具的文件上限为 64 MiB");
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
        notify("文件不是有效的 UTF-8 文本，请使用字节编码或摘要工具");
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
      notify("无法访问剪贴板，请在结果区选择并复制");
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
        if (saved) notify("已保存结果");
      } catch (e) {
        notify("保存失败：" + String(e));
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
  const filter = (t: Tool) =>
    `${t.name} ${t.id} ${t.keywords} ${t.description} ${t.operations.map((o) => o.label).join(" ")} ${categoryMap.get(t.category)?.name}`
      .toLowerCase()
      .includes(query.toLowerCase());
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
            <small>YOUR EVERYDAY WORKBENCH</small>
          </span>
        </button>
        <button className="search-launch" onClick={() => setPalette(true)}>
          <Search size={16} />
          <span>搜索工具</span>
          <kbd>⌘ K</kbd>
        </button>
        <nav aria-label="工具导航">
          <div className="nav-main">
            <button
              className={
                current === "home" && collection === "all" ? "selected" : ""
              }
              onClick={() => home()}
            >
              <Grid2X2 size={17} />
              全部工具<span>46</span>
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
              我的收藏<span>{favorites.length}</span>
            </button>
            <button
              className={
                current === "home" && collection === "recent" ? "selected" : ""
              }
              onClick={() => home("recent")}
            >
              <Clock size={17} />
              最近使用
            </button>
          </div>
          <div className="nav-caption">
            工具分类 <span>10</span>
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
          本地处理 · 无需上传<span className="version">v0.1.0</span>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              className="icon-button"
              aria-label="切换侧边栏"
              onClick={() => setSidebar(!sidebar)}
            >
              {sidebar ? <PanelLeftClose size={18} /> : <PanelLeft size={18} />}
            </button>
            <span>工作台</span>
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
              {desktop ? "macOS Native" : "Rust + WebAssembly"}
            </span>
            <button
              className="icon-button"
              aria-label="快捷键帮助"
              onClick={() => setHelp(true)}
            >
              <Keyboard size={18} />
            </button>
            <button
              className="icon-button"
              aria-label="切换主题"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            >
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </header>
        {!tool ? (
          <div className="home-content">
            <div className="home-intro">
              <div>
                <div className="eyebrow">
                  <span /> BUILT FOR YOUR FLOW
                </div>
                <h1>
                  小工具，<span>大有用处。</span>
                </h1>
                <p>
                  从格式转换到内容整理，常用工具都在这里。
                  <br />
                  所有计算留在你的设备上，专注手头的工作。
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
                本地优先
              </span>
              <span>
                <Globe size={17} />
                离线可用
              </span>
              <span>
                <Terminal size={17} />
                CLI · Web · Desktop
              </span>
              <span className="strip-total">10 个分类，46 个工具</span>
            </div>
            <div className="catalog-heading">
              <div>
                <h2>
                  {collection === "favorites"
                    ? "我的收藏"
                    : collection === "recent"
                      ? "最近使用"
                      : categoryMap.get(collection)?.name || "探索工具"}
                </h2>
                <span>{visible.length} 个工具，随时待命</span>
              </div>
              <div className="catalog-search">
                <Search size={16} />
                <input
                  aria-label="筛选工具"
                  placeholder="搜索名称、功能或关键词…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {query && (
                  <button
                    className="icon-button"
                    aria-label="清除搜索"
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
                全部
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
                <h3>这里还没有工具</h3>
                <p>
                  {query
                    ? "换一个关键词试试。"
                    : "点击工具卡片上的星标，将常用工具收藏到这里。"}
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
                        aria-label={`${favorites.includes(t.id) ? "取消收藏" : "收藏"}${t.name}`}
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
                            {t.operations.length} 项功能{" "}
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
              <span>让工具服务于工作，让时间留给创造。</span>
              <span>
                Crafted with Rust <span className="footer-dot">·</span> kittray
                v0.1.0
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
                aria-label="收藏当前工具"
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
            {tool.id === "markdown" && (
              <div className="markdown-toolbar">
                {[
                  ["标题", "## 标题\n"],
                  ["粗体", "**文字**"],
                  ["斜体", "*文字*"],
                  ["链接", "[链接文字](https://example.com)"],
                  ["代码块", "\n```rust\n// code\n```\n"],
                  ["列表", "\n- 项目一\n- 项目二\n"],
                  [
                    "表格",
                    "\n| 列一 | 列二 |\n| --- | --- |\n| 内容 | 内容 |\n",
                  ],
                ].map(([label, content]) => (
                  <button
                    key={label}
                    onClick={() => {
                      const e = document.querySelector<HTMLTextAreaElement>(
                        'textarea[aria-label="输入内容"]',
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
                  .filter((f) => !f.whenOps || f.whenOps.includes(operation))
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
                      ? "生成设置"
                      : tool.inputKind === "image"
                        ? "输入图片"
                        : "输入"}
                  </h2>
                  <div>
                    <button onClick={() => void sample()}>
                      <Sparkles size={14} />
                      示例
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
                        当前时间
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
                      清空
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
                      <h3>创造一些新内容</h3>
                      <p>
                        调整上方参数，点击生成。
                        <br />
                        使用你设备上的安全随机源。
                      </p>
                    </div>
                  ) : tool.inputKind === "image" ? (
                    <button
                      className="drop-zone"
                      onClick={() => upload.current?.click()}
                    >
                      <Upload size={32} />
                      <strong>{file ? file.name : "点击选择或拖入图片"}</strong>
                      <span>
                        {file
                          ? `${(file.size / 1024).toFixed(1)} KiB`
                          : "PNG、JPEG、GIF、WebP、BMP · 最大 64 MiB"}
                      </span>
                      {file && (
                        <img
                          alt="输入图片预览"
                          src={filePreview || undefined}
                        />
                      )}
                    </button>
                  ) : (
                    <textarea
                      aria-label="输入内容"
                      spellCheck={false}
                      value={input}
                      placeholder={tool.sample || "输入或粘贴内容…"}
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
                        ? "输入 B"
                        : tool.id === "datecalc"
                          ? "结束日期（日期间隔）"
                          : tool.id === "url"
                            ? "Query 参数 JSON 数组"
                            : tool.id === "qr"
                              ? "Wi-Fi 密码（仅 Wi-Fi 模式）"
                              : "第二段输入"}
                    </label>
                    <textarea
                      aria-label="第二段输入"
                      spellCheck={false}
                      value={secondary}
                      placeholder={tool.secondary || ""}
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
                    {file ? file.name : "导入文件"}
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
                  accept={tool.inputKind === "image" ? "image/*" : undefined}
                  onChange={(e) => {
                    if (e.target.files?.[0]) void loadFile(e.target.files[0]);
                    e.target.value = "";
                  }}
                />
              </section>
              <section className="output-panel">
                <div className="panel-header">
                  <h2>
                    结果{" "}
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
                        <span>{view === "preview" ? "源码" : "预览"}</span>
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
                      <span>{copied ? "已复制" : "复制"}</span>
                    </button>
                    <button disabled={!out} onClick={download}>
                      <Download size={14} />
                      导出
                    </button>
                  </div>
                </div>
                <div className="output-area" aria-live="polite">
                  {busy ? (
                    <div className="empty-result">
                      <LoaderCircle className="spin" size={30} />
                      <h3>正在本地处理</h3>
                      <p>
                        {file && tool.id === "hash"
                          ? `文件摘要 ${progress}%`
                          : "首次运行正在初始化 Rust 核心…"}
                      </p>
                    </div>
                  ) : result && !result.ok ? (
                    <div className="error-box" role="alert">
                      <AlertCircle size={22} />
                      <div>
                        <strong>无法完成处理</strong>
                        <p>{result.error?.message}</p>
                        <code>{result.error?.code}</code>
                      </div>
                    </div>
                  ) : out ? (
                    <>
                      {result?.warnings.map((w) => (
                        <div className="warning-box" key={w}>
                          <Info size={15} />
                          {w}
                        </div>
                      ))}
                      {out.binary &&
                      out.mediaType?.startsWith("image/") &&
                      view === "preview" ? (
                        <div className="image-result">
                          <img
                            alt="生成结果"
                            src={`data:${out.mediaType};base64,${out.binary}`}
                          />
                          <p>{out.text}</p>
                          {Boolean(out.data) && (
                            <pre>{JSON.stringify(out.data, null, 2)}</pre>
                          )}
                        </div>
                      ) : out.html && view === "preview" ? (
                        <iframe
                          title="结果预览"
                          sandbox=""
                          srcDoc={`<!doctype html><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><style>body{font:15px/1.75 system-ui;margin:24px;color:${theme === "dark" ? "#cbd5df" : "#243340"};overflow-wrap:anywhere}pre,code{font-family:ui-monospace,monospace;white-space:pre-wrap}pre{padding:16px;border-radius:8px;background:${theme === "dark" ? "#171e27" : "#f1f4f7"}}table{border-collapse:collapse;width:100%;font-size:14px}td,th{border:1px solid #68778755;padding:8px;text-align:left}.tree{margin-left:20px;border-left:1px solid #68778755;padding-left:12px}summary{cursor:pointer}.ins{background:#1c825327}.del{background:#b3484727}mark{background:#c3ad4855;color:inherit}.ln{display:inline-block;width:32px;color:#8995a2}a{color:#66bca7}</style>${out.html}`}
                        />
                      ) : (
                        <textarea
                          aria-label="输出结果"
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
                      <h3>结果将在这里呈现</h3>
                      <p>
                        输入内容，选择参数，然后开始处理。
                        <br />
                        也可以先试试左侧的示例。
                      </p>
                    </div>
                  )}
                </div>
                <div className="output-footer">
                  <span>
                    {result?.ok
                      ? `${duration.toFixed(0)} ms · ${new TextEncoder().encode(out?.text || "").length.toLocaleString()} bytes`
                      : "等待执行"}
                  </span>
                  <span>
                    <ShieldCheck size={12} />
                    仅在本机处理
                  </span>
                </div>
              </section>
            </div>
            <div className="workspace-actions">
              <div className="execution-note">
                <Terminal size={16} />
                <span>
                  CLI：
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
                    结果作为输入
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
                    取消
                  </button>
                ) : (
                  <button
                    className="run-button"
                    aria-label={
                      tool.inputKind === "none" ? "生成结果" : "运行工具"
                    }
                    onClick={() => void run()}
                  >
                    <Play size={15} fill="currentColor" />
                    {tool.inputKind === "none" ? "生成结果" : "运行工具"}
                    <kbd>⌘ ↵</kbd>
                  </button>
                )}
              </div>
            </div>
            <div className="tool-hint">
              <Info size={15} />
              {tool.id === "jwt"
                ? "JWT 仅解码查看，未验证签名。请勿将解码结果视为可信凭证。"
                : tool.id === "calculator"
                  ? "支持 + - * / % ^、括号，以及 abs / sqrt / floor / ceil / round / min / max；采用十进制定点精度。"
                  : tool.id === "cron"
                    ? "请明确表达式方言。这里的 7 字段模式不包含 Quartz L / W / # 扩展。"
                    : tool.id === "image-convert"
                      ? "JPEG 支持质量调节；WebP 使用无损编码，输出不保证一定比原图小。"
                      : tool.id === "regex"
                        ? "采用三端一致的 Rust regex 语法；不支持环视或反向引用。"
                        : tool.id === "units"
                          ? "请选择同一物理维度的单位；day 与 week 表示固定时长，不是日历日期。"
                          : "输入内容默认只保留在当前会话，不会上传或写入历史记录。"}
            </div>
          </div>
        )}
      </div>
      {palette && (
        <div className="modal-backdrop" onMouseDown={() => setPalette(false)}>
          <div
            className="command-palette"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="palette-search">
              <Search size={20} />
              <input
                aria-label="全局搜索工具"
                ref={search}
                placeholder="搜索工具、算法或操作…"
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
              aria-label="关闭帮助"
              onClick={() => setHelp(false)}
            >
              <X size={19} />
            </button>
            <Keyboard size={28} />
            <h2>更快进入工作状态</h2>
            <p>
              <kbd>⌘ / Ctrl K</kbd>搜索全部工具
            </p>
            <p>
              <kbd>⌘ / Ctrl Enter</kbd>运行当前工具
            </p>
            <p>
              <kbd>Esc</kbd>关闭弹层
            </p>
            <hr />
            <p>Rust 核心 · 10 个分类 · 46 个工具</p>
            <button
              className="secondary-button"
              onClick={() => {
                drafts.current.clear();
                setInput("");
                setSecondary("");
                setResult(undefined);
                setFile(undefined);
                notify("已清除会话草稿");
                setHelp(false);
              }}
            >
              <Trash2 size={14} />
              清除全部草稿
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
