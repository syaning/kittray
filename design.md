# kittray: Product Design and Technical Architecture

Updated: 2026-12-02

Status: v0.5.0 with a public Astro website, deployed web tools, and GitHub Release distribution

Delivery targets: standalone CLI, static web app, and desktop application

## 1. Product goals

kittray collects everyday development and office utilities in a single local-first toolbox. Its name combines **kit** and **tray**: useful tools organized within reach.

The first release implements **11 categories, 55 tool pages, and 115 operations**. All three entry points use the same Rust rules. A tool works without an account or an application backend, and input is processed on the user's device.

The navigation hierarchy is **category → tool → operation**. A category groups related tools in the sidebar; a tool has its own page and stable ID; operations appear as tabs within that page. For example, Base64 encoding and decoding share one tool page.

Project documentation, source comments, and CLI usage instructions use English. The graphical interface defaults to English and supports Simplified Chinese; the legacy CLI catalog retains its original display text. Chinese typography, uppercase currency, and Unicode fixtures retain the characters required by those features.

### Product boundaries

- CLI and desktop run without a local HTTP server.
- Web runs as a separately deployable static app and computes through browser WASM.
- macOS is the first verified desktop platform. Windows and Linux require separate build and runtime validation.
- No accounts, cloud synchronization, uploaded input, advertising, or telemetry are included.
- Theme, favorites, and recent tool IDs may be stored locally. Input drafts live only in the current session.
- Tools are registered at build time. Dynamic plugins, arbitrary scripting, mobile apps, and a plugin marketplace are outside v0.1.0.

## 2. Technical decisions

| Area                | Choice                                           | Reason                                                                        |
| ------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------- |
| Tool logic          | Rust shared core                                 | The same transformations compile to native binaries and browser WASM          |
| CLI                 | Rust and clap                                    | Independent executable with files, pipes, predictable options, and exit codes |
| Shared interface    | React, TypeScript, Vite                          | Reuse navigation, editors, forms, and previews across browser and desktop     |
| Browser computation | wasm-bindgen in a Web Worker                     | Keep tool computation local and off the main UI thread                        |
| Desktop             | Tauri 2 and native Rust IPC                      | Reuse the interface while providing native clipboard and save dialogs         |
| Catalog             | Shared JSON metadata                             | Stable categories, tool IDs, operations, defaults, and examples               |
| Distribution        | CLI archive, static web archive, macOS app / DMG | Each entry point can be used independently                                    |

Rust is the confirmed implementation language. The interface does not need to be written in Rust to share Rust computation.

Go and Wails were considered during initial planning. The chosen architecture favors a single Rust core that also runs in an independently deployed browser application. GPUI or another native renderer would require a separate assessment of browser support, text editing, IME behavior, accessibility, clipboard access, and packaging before replacing the shared web interface. Neither alternative is a current implementation dependency.

### Implemented dependencies

- Date and time: `chrono`, `chrono-tz`, and `cron`.
- Data: `serde_json` with arbitrary precision and preserved key order, `serde_yaml`, `toml`, and `csv`.
- Encoding and checksums: `base64`, `sha2`, `md-5`, `hmac`, `crc`, `hex`, and escaping libraries.
- Text: `unicode-segmentation`, `regex`, `convert_case`, and `similar`.
- Generation: `rand` and `uuid`.
- Images and codes: `image`, `qrcode`, `rqrr`, and `barcoders`.
- Content: `pulldown-cmark`, `ammonia`, and `rust_decimal`.

`Cargo.lock` and `pnpm-lock.yaml` pin the resolved dependencies. `wasm-bindgen` and its CLI must both use version 0.2.100. Dependency license texts are collected in `THIRD_PARTY_NOTICES.md`.

## 3. Implemented feature map

Operation IDs below match `catalog.json`. Tool-specific options and defaults are available through `kittray describe <tool>`.

### 3.1 Date and time (`datetime`)

| Tool ID     | Operations                  | Behavior                                                                                      |
| ----------- | --------------------------- | --------------------------------------------------------------------------------------------- |
| `timestamp` | `from-unix`, `to-unix`      | Seconds, milliseconds, microseconds, nanoseconds, explicit time zones, and precision handling |
| `timezone`  | `convert`                   | Represent the same instant in different IANA time zones                                       |
| `datecalc`  | `add`, `difference`, `info` | Calendar arithmetic, fixed durations, intervals, and calendar information                     |
| `cron`      | `inspect`                   | Parse fields, validate dialects, and preview scheduled instants                               |

Time-zone data is bundled through the locked `chrono-tz` dependency. Ambiguous local times require an explicit earlier / later choice; nonexistent local times and leap seconds are rejected. Reducing timestamp precision requires an explicit policy when information would be lost.

Five- and six-field Cron use Unix weekday numbering (`0` / `7` = Sunday) and OR semantics when both day-of-month and weekday are restricted. Seven-field Cron includes a year, uses weekdays `1`–`7` and AND semantics, and is not a complete Quartz implementation. `?`, `L`, `W`, and `#` extensions are unsupported.

### 3.2 Data formats (`data`)

| Tool ID        | Operations                                             | Behavior                                                                                       |
| -------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `json`         | `format`, `minify`, `validate`, `tree`, `sort`, `path` | Preserve numeric precision, reject duplicate keys, preview trees, and query JSON Pointer paths |
| `yaml`         | `format`, `validate`, `inspect`                        | Format and inspect YAML, including multiple documents                                          |
| `toml`         | `format`, `validate`, `inspect`                        | Validate configuration and inspect its fields                                                  |
| `csv`          | `preview`, `export`                                    | Delimiters, headers, column selection, quoted fields, and table previews                       |
| `data-convert` | `convert`                                              | Convert between supported JSON, YAML, TOML, and CSV representations                            |

Formatting stays within one format; conversion is a separate tool. JSON input reaches Rust as text, avoiding JavaScript numeric conversion. Target formats that cannot preserve a number's precision or type produce an explicit error. TOML has no null type and restricts integer ranges. CSV conversion uses object arrays, treats fields as strings, and rejects nested output fields.

### 3.3 Encoding and escaping (`encoding`)

| Tool ID       | Operations                       | Behavior                                                                 |
| ------------- | -------------------------------- | ------------------------------------------------------------------------ |
| `base64`      | `encode`, `decode`               | Standard / URL-safe alphabets, padding options, and binary file handling |
| `url-codec`   | `encode`, `decode`               | URL component and form encoding with explicit space / plus rules         |
| `hex`         | `encode`, `decode`               | Bytes and hexadecimal text, case, separators, and validation             |
| `unicode`     | `encode`, `decode`, `codepoints` | Unicode escapes, surrogate pairs, and code-point inspection              |
| `html-entity` | `encode`, `decode`               | Escape and restore HTML entities                                         |

Base64 and hexadecimal operate on bytes. Non-UTF-8 decoded data can be exported without a lossy text conversion. Unicode escape conversion does not silently normalize text with NFC or NFKC.

### 3.4 Digests and checksums (`checksum`)

| Tool ID | Operations      | Behavior                                                                                   |
| ------- | --------------- | ------------------------------------------------------------------------------------------ |
| `hash`  | `digest`, `all` | MD5, SHA-256, SHA-512, file / text inputs, expected digest comparison, Hex / Base64 output |
| `hmac`  | `digest`        | SHA-256 / SHA-512 message authentication with explicit key encoding                        |
| `crc`   | `checksum`      | Named CRC32 variants, parameter inspection, and expected value comparison                  |

File and text hashing share a tool page. Base64 is encoding, a hash is a digest, HMAC is a message authentication code, and CRC is a checksum. MD5 is included for compatibility with existing systems.

### 3.5 Text processing (`text`)

| Tool ID      | Operations                                                                    | Behavior                                                                         |
| ------------ | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `text-stats` | `stats`                                                                       | UTF-8 bytes, code points, graphemes, words, lines, and non-whitespace characters |
| `lines`      | `dedup`, `sort`, `remove-empty`, `filter`, `number`, `affix`, `join`, `split` | Order-aware cleanup and line editing                                             |
| `case`       | `camel`, `pascal`, `snake`, `kebab`, `upper`, `lower`, `title`                | Common case and identifier styles                                                |
| `whitespace` | `trim`, `collapse`, `tabs-to-spaces`, `spaces-to-tabs`, `lf`, `crlf`, `bom`   | Explicit whitespace and newline transformations                                  |
| `diff`       | `compare`                                                                     | Line and inline differences with optional whitespace handling                    |
| `regex`      | `match`, `replace`                                                            | Match groups and replacement previews using Rust regex semantics                 |

Word counts follow Unicode word-boundary rules, not language-specific linguistic segmentation. Rust regex does not implement backreferences or lookaround. Limits prevent large patterns, captures, or comparisons from blocking the interface indefinitely.

### 3.6 Generators (`generator`)

| Tool ID       | Operations          | Behavior                                                     |
| ------------- | ------------------- | ------------------------------------------------------------ |
| `uuid`        | `generate`          | UUID v4 and v7, batching, and export                         |
| `password`    | `generate`          | Secure random passwords with selected character classes      |
| `random`      | `string`, `integer` | Bounded random integers or strings with optional uniqueness  |
| `placeholder` | `generate`          | Chinese / English placeholder paragraphs and Markdown output |

Random generation uses the platform's secure randomness source. Impossible uniqueness requests and incompatible password lengths produce errors. Generated content is not stored in application history.

### 3.7 Images and codes (`image`)

| Tool ID         | Operations                         | Behavior                                                           |
| --------------- | ---------------------------------- | ------------------------------------------------------------------ |
| `qr`            | `text`, `wifi`                     | Text / URL and Wi-Fi templates, error correction, SVG / PNG export |
| `qr-read`       | `decode`                           | Decode one or more QR codes from an image                          |
| `barcode`       | `generate`                         | Code128 B, EAN13, Code39, SVG / PNG export                         |
| `image-resize`  | `resize`, `crop`, `rotate`, `info` | Dimensions, image metadata, crop bounds, and right-angle rotation  |
| `image-convert` | `convert` | Batch PNG / JPEG / lossless WebP / BMP conversion |
| `image-compress` | `compress` | JPEG quality, lossless PNG compression and WebP export |
| `image-icon` | `generate` | Multi-size ICO, contain padding or centered crop |

Input supports PNG, JPEG, GIF, WebP, BMP, and ICO. Animated inputs require explicit first-frame extraction in conversion, compression, and icon generation. EXIF orientation is corrected; EXIF is removed by default and may be preserved for PNG / JPEG / WebP. Embedded RGB or grayscale ICC profiles are converted to sRGB. CMYK, high-bit-depth, unsupported profiles, and oversized inputs fail explicitly. JPEG quality and PNG compression have separate controls; WebP output is lossless.

The graphical workbench imports up to 100 files, runs a sequential queue, previews only the selected file, and exports individual files or a ZIP with a JSON report. A failed file does not discard completed results. Browser and desktop batches use a cancelable WASM worker; the CLI uses the same core natively, with repeated `--input` paths or `--batch`. Limits are 64 MiB per file, 128 MiB total input, 16 million pixels, 8192 pixels per side, 20 MiB per converted image, and 120 MiB retained batch results. See [docs/images.md](docs/images.md).

### 3.8 Web and networking (`web`)

| Tool ID       | Operations                | Behavior                                                          |
| ------------- | ------------------------- | ----------------------------------------------------------------- |
| `url`         | `parse`, `query`, `build` | Inspect components and edit queries without losing duplicate keys |
| `jwt`         | `inspect`                 | Decode header / payload and interpret timestamp claims            |
| `ip`          | `inspect`                 | IPv4 / IPv6, CIDR ranges, counts, and numeric representation      |
| `http-status` | `search`                  | Offline HTTP status lookup                                        |
| `mime`        | `search`                  | Offline MIME type and extension lookup                            |

JWT results are explicitly marked as having an unverified signature. These tools inspect data locally; they do not perform remote DNS lookup, network probing, or server-side requests.

### 3.9 Conversion (`converter`)

| Tool ID      | Operations  | Behavior                                                              |
| ------------ | ----------- | --------------------------------------------------------------------- |
| `radix`      | `convert`   | Bases 2 / 8 / 10 / 16, signed values, bit widths, and overflow checks |
| `storage`    | `convert`   | Decimal and binary storage units                                      |
| `units`      | `convert`   | Length, mass, area, volume, temperature, and duration                 |
| `color`      | `convert`   | HEX, RGB, HSL, and alpha                                              |
| `calculator` | `calculate` | Decimal expressions, precedence, functions, and rounding              |

Conversions reject incompatible dimensions and out-of-range values. Decimal arithmetic avoids binary floating-point surprises for supported expressions. The calculator parses a restricted grammar and does not evaluate arbitrary scripts.

### 3.10 Content and office (`office`)

| Tool ID    | Operations                                         | Behavior                                                        |
| ---------- | -------------------------------------------------- | --------------------------------------------------------------- |
| `markdown` | `render`                                           | Edit, sanitize, and preview Markdown with tables and task lists |
| `table`    | `format`                                           | Convert delimited tabular text into aligned Markdown tables     |
| `chinese`  | `spacing`, `halfwidth`, `fullwidth`, `punctuation` | Chinese / Latin spacing, character width, and punctuation       |
| `money`    | `convert`                                          | Chinese uppercase RMB amounts with an explicit rounding policy  |

Markdown previews remove executable content and remote media. Chinese text transformations show before / after results. Currency conversion accepts a bounded decimal amount and requires an explicit policy when more than two fractional digits are supplied.

### 3.11 PDF (`pdf`)

The PDF category contains `pdf-pages` (merge, split, extract, delete, reorder, reverse, rotate), `pdf-images` (images-to-PDF and PDF-to-images), `pdf-text`, `pdf-info`, `pdf-metadata` (inspect, replace, clear), `pdf-compress`, and `pdf-security` (AES-256 encrypt / password-based decrypt).

`lopdf` handles editing and text extraction; `hayro` handles rasterization with bundled standard font substitutes and CMaps. Both compile to native Rust and WASM, so the CLI remains standalone. The graphical PDF workbench uses a cancelable WASM worker in both browser and desktop, plus the existing native save adapter on desktop. Source files and passwords are component state, excluded from drafts and reports. Multi-file requests use `options.files`; single-file callers may continue using `bytes`. The CLI translates repeated `--input` paths into the same contract and accepts password files without requiring command-line password literals.

Page selection is explicit and checked, inherited page resources are materialized before restructuring, and interactive forms are rejected for restructuring. Split and multi-page image outputs are ZIP archives with a JSON report. Single-document edits preserve encryption; merging protected inputs requires explicit prior decryption. The renderer checks output dimensions before bitmap allocation. Limits, rendering caveats, signature effects, metadata scope, and verification details are specified in [docs/pdf.md](docs/pdf.md).

## 4. Architecture and repository structure

```mermaid
flowchart LR
    CLI[Standalone Rust CLI] --> NATIVE[Native kittray-core]
    DESKTOP[Tauri desktop and shared UI] --> IPC[Native IPC adapter]
    IPC --> NATIVE
    WEB[Static web and shared UI] --> WORKER[Web Worker]
    DESKTOP -->|Cancelable image and PDF operations| WORKER
    WORKER --> WASM[WASM kittray-core]
    CATALOG[catalog.json] --> CLI
    CATALOG --> DESKTOP
    CATALOG --> WEB
```

Native and WASM targets compile the same core source. They are separate local execution targets, not clients of a shared application server.

```text
kittray/
├── Cargo.toml / Cargo.lock
├── catalog.json
├── crates/
│   ├── core/              # kittray-core: transformations and protocol
│   ├── cli/               # kittray-cli: files, pipes, arguments, output
│   └── wasm/              # kittray-wasm: browser bindings
├── apps/desktop/          # kittray-desktop: Tauri host and native adapters
├── web/                   # Shared React / TypeScript interface
├── scripts/               # Build, catalog, packaging, and notices
├── tests/                 # Shared vectors and CLI / browser tests
├── README.md
└── design.md
```

### Core and adapters

The core owns parsing, option validation, transformations, limits, and structured results. It does not own UI state, file dialogs, clipboard access, or deployment.

The CLI adapter owns argument parsing, stdin / file access, streaming I/O, output paths, and exit codes. The web adapter loads WASM in a worker and handles browser files, clipboard, downloads, and progress. The desktop adapter uses Tauri IPC for native computation and system clipboard / save dialogs. Browser-oriented helpers may still be used where a native capability is unnecessary.

### Request and response contract

The shared request contains:

| Field       | Purpose                                                             |
| ----------- | ------------------------------------------------------------------- |
| `tool`      | Stable tool ID                                                      |
| `op`        | Operation ID within that tool                                       |
| `input`     | Primary text input                                                  |
| `secondary` | Optional second text input                                          |
| `options`   | Tool option object                                                  |
| `bytes`     | Optional Base64-encoded bytes for binary operations                 |
| `now`       | Explicit time context for repeatable tests and time-dependent tools |

Responses contain `ok` and either `output` or `error`, with optional warnings. Output may include text, a MIME type, a filename, an HTML preview, or Base64-encoded binary data. Errors include a stable code and a readable message.

The current implementation uses shared catalog metadata and a generic request type. It does not generate a full operation-level TypeScript discriminated union. A future type generator must preserve the same runtime validation.

Large-file digests use a separate incremental state API. Adapters provide chunks and finalize the result instead of putting a complete large file into one JSON request.

## 5. Interface behavior

- The sidebar groups tools by category and provides favorites and recent tools.
- Search matches tool metadata; the command palette is available through the displayed keyboard shortcut.
- Each tool page contains operation tabs, tool-specific options, input, output, and a CLI equivalent.
- Examples initialize a valid request for the selected operation.
- Output supports text, trees, tables, diffs, Markdown, and images as appropriate.
- Copy and export follow the host adapter's available capabilities.
- Session drafts allow switching tools without immediately losing in-progress input.
- Theme and navigation metadata are stored locally; input history is not persisted.
- Narrow screens use a responsive layout with collapsible navigation and vertically arranged panels.

The first release uses native text areas and dedicated preview components. A richer editor such as CodeMirror is a future improvement, not a current dependency. Future editing work should validate IME composition, selection, undo, large text, keyboard focus, and accessibility on browser and desktop WebViews.

## 6. Limits and data handling

| Area                   | Current limit or rule                                                 |
| ---------------------- | --------------------------------------------------------------------- |
| Complete request input | 64 MiB                                                                |
| Text response          | 20 MiB                                                                |
| JSON tree preview      | 1 MiB                                                                 |
| Diff                   | 256 KiB, 4,000 lines, 4,096 bytes per line                            |
| Regular expressions    | 8 KiB pattern, 5 MiB input, bounded captures and output               |
| CSV and line tools     | At most 100,000 rows / lines                                          |
| Barcode input          | At most 128 bytes                                                     |
| Image resize output    | Dimensions up to 8,192 and at most 16 million pixels                  |
| Cron preview           | At most 100 occurrences                                               |
| CLI output files       | Refuse overwrite unless `--force`; input and output paths must differ |

Tool options may impose tighter bounds. Limits are enforced in Rust as well as represented in UI forms where practical.

Input stays local. The web service worker caches only application resources. A rename migration removes earlier `toolkits-*` application caches while installing the `kittray-*` cache. Native dialogs receive the output the user chooses to copy or save.

## 7. CLI contract

The public executable is `kittray`. Rust packages use the `kittray-*` prefix.

```sh
kittray list
kittray describe json
printf '%s' '{"a":1}' | kittray json format --indent 2
kittray timestamp from-unix --text 0 --unit ms --to-tz Asia/Shanghai
kittray base64 decode --input payload.b64 --output decoded.bin
kittray hash sha256 --input archive.zip
kittray qr text --text 'https://example.com' --format svg --output qr.svg
kittray hash digest --text hello --set algorithm=md5 --output-mode json
```

`date` aliases `timestamp`; hash algorithm names are accepted as operation shortcuts. The catalog and `--help` define the supported public interface.

- Input: `--text`, `--input`, or stdin; optional `--secondary` / `--secondary-file`.
- Options: repeated `--set key=value`, a JSON `--options` object, or supported convenience flags.
- Output: raw text / bytes by default, structured results with `--output-mode json`, files with `--output`.
- Exit codes: `0` success, `2` invalid arguments / data, `3` I/O failures.
- File and pipe Hash / Base64 support streaming. Broken pipes do not produce a failure trace.

## 8. Build and distribution

The commands and prerequisites in README are the primary build instructions:

1. Install dependencies and the WASM target / matching wasm-bindgen CLI.
2. Build the standalone CLI.
3. Build WASM and the static web interface.
4. Build the desktop application using the existing web output.
5. Collect archives, licenses, checksums, and verification reports with `pnpm release`.

The macOS bundle uses `dev.syaning.kittray` and the display name `kittray`. Its minimum macOS version is configured in `apps/desktop/tauri.conf.json`. The local Apple Silicon app is ad-hoc signed; Apple Developer ID notarization is not configured.

Build output, downloaded toolchains, local caches, test reports, generated WASM, generated Tauri schemas, and release archives are excluded from Git. Source manifests and both dependency lockfiles are tracked. The repository contains source code, not prebuilt releases.

The static web archive includes a Python standard-library server and `start-web.command`. Its ZIP preserves executable permissions and UTF-8 filenames. The DMG is created without Finder automation. Release output includes `SHA256SUMS` and `release-manifest.json`.

## 9. Verification

- Native Rust tests run the shared vectors and check precision, format mapping, Markdown resource filtering, incremental digests, and QR round trips.
- CLI tests run 176 shared vectors, binary pipes, streamed file processing, and overwrite protection.
- Browser tests run the WASM vectors and all 115 operations across 55 tool pages.
- Browser coverage includes exports, image previews, responsive layout, offline refresh, legacy cache cleanup, and unexpected external requests.
- Desktop verification covers launch, the renamed application and window title, native IPC, and JSON numeric precision. Earlier v0.1.0 verification also exercised native copy / save, file hashing, Markdown, and QR previews.
- macOS signatures, archive contents, executable modes, checksums, and the packaged CLI are checked during local release verification.

Source checks include `cargo fmt --all --check` and `pnpm exec tsc --noEmit`. Runtime results and screenshots are local artifacts, not claims of untested platform support.

## 10. Extension workflow and future work

To add a tool:

1. Define its category, stable ID, operations, options, defaults, and limits.
2. Implement the transformation in the shared Rust core.
3. Add semantic vectors, including invalid input and meaningful boundaries.
4. Register the catalog metadata and any dedicated preview behavior.
5. Verify native CLI, browser WASM, and macOS behavior with equivalent parameters.
6. Rebuild artifacts and update documentation when the public contract changes.

Possible follow-up work includes richer text editing, operation-level generated types, optional history with explicit retention controls, automated cross-platform packaging, and Windows / Linux runtime validation. Native-rendered UI, global shortcuts, a system tray, updates, and dynamic plugins require their own product and platform assessments.

No network-dependent tool should silently upload local input. If a future feature requires a server or an unsupported platform capability, its behavior must be explicit in the tool contract and interface.

## 11. Public project website

The website is an independent Astro static application in `site/`, adapted from the MIT-licensed AstroWind template. It uses the existing kittray visual identity and actual application screenshots. Its pages include the homepage, the category directory, 55 tool guides, getting-started and platform documentation, downloads, changelog, privacy, and template credits.

The directory is keyed by the shared `catalog.json` tool IDs and operation counts, with localized names, descriptions, and parameter labels shared with the application. It links directly to the existing app's hash routes. Website pages do not load the app's React / WASM runtime, and the website does not register a service worker.

The public website and app use two Cloudflare Workers Static Assets deployments, named `kittray-site` and `kittray-app`. The first deployment uses the account's workers.dev subdomain. Production website builds use real `SITE_URL` and `PUBLIC_APP_URL` HTTPS origins for canonical URLs, sitemaps, social metadata, and deep links. Placeholder or local origins are rejected by the website deployment script.

The repository is public. Downloads are served from GitHub Releases; R2 is not used. A build-time fetch reads only stable published releases and uploaded assets from the expected GitHub repository. The download page displays available package names, sizes, release notes, and checksum links. It shows an explicit unpublished state when no release is available.

GitHub Actions verifies static pages, resources, navigation, mobile layouts, theme persistence, command copying, and deep links into the working tool app. Deployment requires explicitly configured Cloudflare secrets and public-origin variables. Pull requests do not deploy with production credentials. The release workflow builds native macOS Apple Silicon packages, tests them, stages assets in a draft, and publishes only after uploads complete.

## 12. Internationalization

The website and graphical applications default to English and support Simplified Chinese. Locale metadata is declared in `shared/i18n/locales.json`; `app`, `catalog`, `site`, and `core` JSON resources are split by domain. The React interface, Astro tool guides, and Rust diagnostics use the same language resources. Frontend translation keys are type-checked and coverage checks compare keys and placeholders.

English website pages keep the existing root URLs. Other locales use a locale prefix, starting with `/zh/`. One route generator and shared views render every language, including localized documentation, canonical URLs, alternate-language links, Open Graph locale metadata, and sitemap alternates. Language selection preserves the current page. Tool links carry an explicit `lang` query parameter across the two origins.

The application uses query parameter, saved preference, then English in that order. Browser language does not override this default. Changing language preserves tools, operations, inputs, parameters, favorites, and existing results; it does not rerun computations. Both language packs are bundled for offline switching. User text, machine IDs, numeric values, binary data, and intentional Chinese output are not translated. Unknown third-party errors retain their original diagnostics. Contributor details and extension steps are documented in `docs/i18n.md`.

## 13. Settings and personal tool discovery

The browser and desktop applications share a top-bar Settings dialog with Appearance and Language sections. Theme cards preview light and dark modes; the language menu uses the shared locale registry. Preferences take effect immediately, persist locally, and retain existing storage keys during upgrades. Settings do not rerun tools or clear inputs and results. Command/Ctrl + comma opens the panel; native dialog behavior provides modality, keyboard access, Escape dismissal, and focus return.

Section definitions and controls are isolated from the workbench, and typed preference definitions validate stored values. Additional settings can be added to the section registry and control map without changing tool implementations. Extension details are in `docs/settings.md`.

All tools remain discoverable by default. Categories and global search cover the complete catalog; Favorites is the personal selection. Individual visibility switches are deferred because maintaining another list would add setup work and could obscure newly added tools. If catalog growth justifies further customization, first consider a default start view and favorite ordering. Future installable plugins may have separate enablement controls.
