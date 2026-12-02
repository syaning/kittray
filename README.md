# kittray

A local-first developer and office toolbox built with Rust. Version 0.5.0 includes **11 categories, 55 tools, and 115 operations**, available as a standalone CLI, a static web application, and a macOS desktop application.

The name combines **kit** and **tray**: everyday tools kept within reach.

- [Website and documentation](https://kittray-site.khronosyn.workers.dev/)
- [Open the online tools](https://kittray-app.khronosyn.workers.dev/)
- [Download from GitHub Releases](https://github.com/syaning/kittray/releases/latest)

- **Shared Rust core:** native execution for the CLI and most desktop tools; WebAssembly workers for browsers and cancelable desktop image / PDF operations.
- **Local processing:** no account, application backend, input uploads, or telemetry. The web app works offline after its application resources have been cached.
- **Shared interface:** search, categories, favorites, recent tools, session drafts, examples, copy, export, themes, and responsive layouts.
- **English and Chinese:** the website and graphical apps default to English and include a language selector. Tool IDs, option values, inputs, and functional Unicode samples remain unchanged.
- **Image batches:** local PNG, JPEG, WebP, BMP, GIF, and ICO import; explicit first-frame extraction, orientation correction, sRGB conversion, previews, and ZIP export. See [docs/images.md](docs/images.md) for format rules and limits.
- **Personal settings:** open Settings from the app's top bar or Command/Ctrl + comma to choose light or dark appearance and interface language. Preferences apply immediately, persist locally, and work offline. See [docs/settings.md](docs/settings.md) for extension and tool-discovery decisions.

## Tools

| Category              | Tools                                                                                  |
| --------------------- | -------------------------------------------------------------------------------------- |
| Date and time         | Unix timestamps, time zones, date calculations, Cron inspection                        |
| Data formats          | JSON, YAML, TOML, CSV, format conversion                                               |
| Encoding and escaping | Base64, URL encoding, hexadecimal, Unicode escapes, HTML entities                      |
| Digests and checksums | MD5 / SHA-256 / SHA-512, HMAC, CRC32                                                   |
| Text processing       | Statistics, line operations, case conversion, whitespace, diff, regular expressions    |
| Generators            | UUID, passwords, random data, placeholder text                                         |
| Images and codes      | QR generation and reading, barcodes, image resizing, batch conversion / compression, multi-size ICO                     |
| PDF                   | Merge, split, extract, delete, reorder, rotate, images, text, metadata, optimization, passwords |
| Web and networking    | URL parsing and construction, JWT inspection, IP / CIDR, HTTP status codes, MIME types |
| Conversion            | Number bases, storage sizes, physical units, colors, decimal expressions               |
| Content and office    | Markdown, Markdown tables, Chinese typography, Chinese uppercase currency              |

See [design.md](design.md) for the complete feature map and architecture. The executable interface is defined by `catalog.json`, `kittray list`, and `kittray describe <tool>`.

PDF behavior, supported formats, password handling, limits, and examples are documented in [docs/pdf.md](docs/pdf.md).

## Quick start: CLI

Use the standalone binary from a local release build, or build it with `pnpm build:cli`. The resulting executable is `target/release/kittray`.

```sh
./kittray list
./kittray describe json
./kittray json format --text '{"id":9007199254740993}'
printf '%s' 'hello' | ./kittray base64 encode
./kittray base64 decode --input payload.b64 --output decoded.bin
./kittray hash sha256 --input archive.zip
./kittray timestamp from-unix --text 0 --unit ms --to-tz Asia/Shanghai
./kittray regex match --text 'hello 123' --set 'pattern=\d+'
./kittray qr text --text 'https://example.com' --format png --output qr.png
./kittray qr-read --input qr.png
./kittray image-convert --input a.png --input b.jpg --format webp --output images.zip
./kittray image-icon --input logo.png --set sizes=16,32,48,128,256 --output logo.ico
./kittray pdf-pages merge --input a.pdf --input b.pdf --output merged.pdf
./kittray pdf-images to-images --input document.pdf --set pages=1-3 --output pages.zip
./kittray pdf-security encrypt --input document.pdf --new-password-file password.txt --output protected.pdf
./kittray calculator --text '0.1 + 0.2'
./kittray data-convert --text '{"name":"kittray"}' --set from=json --set to=yaml
```

- Syntax: `kittray <tool> [operation]`. Omit the operation to use the tool's first operation.
- Use repeated `--set key=value` arguments or `--options '{...}'` to supply tool options.
- Use `kittray describe <tool>` for available operations, defaults, and examples.
- Provide input with `--text`, `--input`, or stdin. Tools with two inputs also accept `--secondary` or `--secondary-file`.
- Use `--output-mode json` for a structured response; the default prints the tool result directly.
- Use `--output` to write a file. Existing files require `--force`; input and output paths must differ.
- Exit codes: `0` for success, `2` for invalid arguments or data, and `3` for I/O failures.
- File and pipe hashing / Base64 use streaming I/O. Other complete inputs are limited to 64 MiB, text output to 20 MiB, with additional image limits.

## Quick start: web

After building, serve `web/dist` over HTTP(S):

```sh
pnpm preview
```

Alternatively, use any static server with the correct WASM MIME type:

```sh
python3 -m http.server 4173 --bind 127.0.0.1 --directory web/dist
```

Open <http://127.0.0.1:4173>. Loading `index.html` directly with `file://` cannot initialize WASM and workers.

The packaged web archive includes `start.py` and `start-web.command`. On macOS, double-click `start-web.command`, or run `python3 start.py` after extraction. This launcher uses the Python standard library and opens a local browser tab.

The web app needs a complete first load before offline use. Its service worker caches application assets; tool calculations stay on the device. HTTPS is required for service workers on remote hosts; localhost works for development.

## Build from source

Prerequisites:

- Rust stable and the `wasm32-unknown-unknown` target. This version was verified with Rust 1.97.1.
- Node.js 24.22 or later in the Node.js 24 release line, and pnpm as pinned in `package.json`. The website and Cloudflare CLI use this runtime.
- Python 3 for fixture generation, CLI tests, web archive packaging, and the standalone web launcher.
- Platform build tools. macOS requires Xcode Command Line Tools; desktop packaging uses Tauri 2.

```sh
git clone git@github.com:syaning/kittray.git
cd kittray

rustup target add wasm32-unknown-unknown
pnpm install --frozen-lockfile
cargo install wasm-bindgen-cli --version 0.2.100 --locked --root .tools

pnpm build:web
cargo test --workspace --locked
pnpm build:cli
pnpm build:desktop
pnpm release
```

`build:desktop` and workspace tests require the existing `web/dist`; run `build:web` first on a clean checkout and after changing the interface or Rust core. `build:ui` rebuilds only the interface and reuses the generated WASM. `build:desktop` creates the macOS DMG without Finder automation.

The CLI and desktop application do not bundle Node.js, pnpm, or the Rust toolchain. Locally installed toolchains in `.tools/` are ignored by Git and must be installed separately on a fresh checkout.

If a host application's embedded Node.js runtime rejects native modules because of a signing Team ID mismatch, use an official Node.js installation in `PATH`.

## Development and verification

```sh
pnpm dev                   # Start the UI development server; build WASM first.
pnpm preview               # Serve the production web build on port 4173.
cargo test --workspace --locked
cargo fmt --all --check
pnpm exec tsc --noEmit
python3 -m pip install -r tests/requirements-pdf.txt # Development-only PDF validation.
python3 tests/cli.py        # Requires pnpm build:cli.
pnpm test:web              # Requires pnpm preview, local Google Chrome, and the PDF test dependencies.
```

- `catalog.json` is the shared tool catalog; `scripts/catalog.py` generates it.
- `tests/vectors.json` contains 176 shared semantic vectors. Regenerate it with `python3 scripts/test-vectors.py` after intentional catalog changes.
- Rust tests cover all operations, invalid input, streaming digests, QR round trips, and format-conversion types.
- CLI tests cover the shared vectors, binary pipes, streaming files, image batch archives, and overwrite protection.
- Browser tests run the shared vectors and all 115 UI operations, and verify exports, responsive layout, offline use, image batches, cancellation, and legacy cache cleanup.
- Reports and screenshots are written to `artifacts/` and are excluded from source control.

## Project website

The bilingual project website uses Astro with customized AstroWind components. It includes the product homepage, 55 tool detail pages, searchable categories, documentation, downloads, changelog, and privacy information. The existing React / WASM application is deployed separately.

```sh
pnpm dev:site              # Website development on port 4321.
pnpm check:i18n
pnpm check:site
pnpm build:site
pnpm preview:site          # Serve the built website on port 4321.
pnpm preview               # Serve the tool app on port 4173.
pnpm test:site             # Requires both preview servers and Chrome.
```

Downloads link directly to uploaded assets from published stable GitHub Releases. Drafts, prereleases, and unfinished uploads are excluded. Release information is fetched during the website build; an unpublished state is shown when no release exists.

The website and app use Cloudflare Workers Static Assets and the pinned `cf` CLI. `pnpm deploy:app` publishes the app; `SITE_URL` and `PUBLIC_APP_URL` must be set to the actual HTTPS origins before `pnpm deploy:site`. See [site/DEPLOYMENT.md](site/DEPLOYMENT.md) for first deployment, GitHub Actions setup, release publishing, and custom domains. See [site/TEMPLATE.md](site/TEMPLATE.md) for template provenance and licensing. See [docs/i18n.md](docs/i18n.md) to add another language.

## Build artifacts

`pnpm release` collects locally built artifacts in `artifacts/release/`. Build CLI, web, and desktop first.

| Artifact                                           | Purpose                                            |
| -------------------------------------------------- | -------------------------------------------------- |
| `kittray` / `kittray-cli-0.4.0-macos-arm64.tar.gz` | Standalone CLI; no Node.js or desktop app required |
| `kittray_0.4.0_aarch64.dmg`                        | macOS Apple Silicon disk image                     |
| `kittray_0.4.0_aarch64.app.zip`                    | macOS application archive                          |
| `kittray-web-0.4.0.zip`                            | Static web app with a local launcher               |
| `SHA256SUMS` / `release-manifest.json`             | File checksums and release metadata                |

Version 0.5.0 has been compiled and run on Apple Silicon macOS. The app uses ad-hoc signing and has not been notarized with an Apple Developer ID. Windows and Linux have Tauri source entry points but have not been validated or packaged in this release.

## Behavior and limits

- JSON rejects duplicate keys and preserves number precision. Path lookup uses JSON Pointer.
- JSON-to-YAML / TOML conversion fails explicitly when the target cannot preserve numeric precision or types. CSV fields are strings; nested objects are not supported in CSV output.
- Dates use the bundled `chrono-tz` time-zone database. The CLI defaults to UTC; the UI can select a time zone. Ambiguous or nonexistent local times are checked; leap-second input is rejected.
- Five- and six-field Cron use Unix weekday numbering (`0` / `7` = Sunday) and OR semantics when both day-of-month and weekday are restricted. Seven-field Cron includes a year, uses weekdays `1`–`7` and AND semantics, and does not implement all Quartz extensions.
- Base64 is encoding; hashes are digests. MD5 is provided for legacy compatibility. JWT inspection does not verify signatures.
- Regular expressions use Rust `regex`, without lookaround or backreferences. Patterns are limited to 8 KiB and input to 5 MiB. Expressions use a restricted decimal parser, not arbitrary code evaluation.
- Diff input is limited to 256 KiB, 4,000 lines, and 4,096 bytes per line. JSON tree previews are limited to 1 MiB. Barcode content is limited to 128 bytes. CSV and line tools accept at most 100,000 rows / lines.
- Image import supports PNG / JPEG / GIF / WebP / BMP / ICO; export supports PNG / JPEG / WebP / BMP. GIF reads the first frame. WebP output is lossless; the quality setting applies to JPEG.
- Markdown previews remove scripts and remote media. Input and generated passwords remain in the current session; favorites, theme, and recent tool IDs are saved locally.

## Repository layout

```text
crates/core/       Rust tool logic and incremental digests
crates/cli/        Standalone command-line application
crates/wasm/       WebAssembly bindings for browser workers
apps/desktop/     Tauri host and native copy / save adapters
web/              Shared React / TypeScript interface
shared/i18n/      Locale registry and domain-specific English / Chinese resources
site/             Astro project website and localized documentation
.github/          Website verification, deployment, and release workflows
catalog.json      Categories, operations, options, and examples
scripts/          Build, packaging, catalog, and license helpers
tests/            Shared vectors and cross-platform verification
design.md         Product design and technical architecture
```

## License

MIT; see [LICENSE](LICENSE). Bundled dependency notices are recorded in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
