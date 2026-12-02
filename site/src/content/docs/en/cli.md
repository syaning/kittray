---
title: Command line
description: Small transformations that fit into your terminal workflow.
---

The `kittray` executable is standalone. It does not require Node.js, the desktop app, or a background server.

## Install

Download the matching CLI archive from [GitHub Releases](https://github.com/syaning/kittray/releases), extract it, and run `./kittray --help`. Put the executable on your `PATH` if you want to use `kittray` from any directory.

You can also build it from source:

```sh
git clone https://github.com/syaning/kittray.git
cd kittray
cargo build --release --locked -p kittray-cli
./target/release/kittray --help
```

## Find a tool

```sh
kittray list
kittray describe json
kittray json format --text '{"project":"kittray","ready":true}'
```

The syntax is `kittray <tool> [operation]`. If the operation is omitted, the tool's first operation is used. `describe` lists operation IDs, options, defaults, and sample input. Catalog display text currently uses Chinese.

## Use files and pipes

```sh
printf '%s' 'hello' | kittray base64 encode
kittray base64 decode --input payload.b64 --output decoded.bin
kittray hash sha256 --input archive.zip
kittray qr text --text 'https://example.com' --format png --output qr.png
```

Provide input with `--text`, `--input`, or stdin. `--input -` explicitly selects stdin. Two-input tools also accept `--secondary` and `--secondary-file`.

## Configure options

```sh
kittray timestamp from-unix --text 0 --unit ms --to-tz Asia/Shanghai
kittray regex match --text 'hello 123' --set 'pattern=\d+'
kittray data-convert --text '{"name":"kittray"}' --options '{"from":"json","to":"yaml"}'
```

Repeat `--set key=value` for multiple options. Values that parse as JSON become JSON values; other values are strings.

## Output and exit codes

By default, the CLI prints the raw result. `--output-mode json` produces a structured response with `ok`, `output`, or `error` fields. `--output` writes to a file; existing files require `--force`. Input and output cannot be the same file.

| Code | Meaning                    |
| ---- | -------------------------- |
| `0`  | Success                    |
| `2`  | Invalid arguments or input |
| `3`  | I/O failure                |

File and pipe Hash / Base64 processing can stream data. Other tools have bounded complete inputs; see [limits](/docs/limits/).

## Image batches

```sh
kittray image-convert --input a.png --input b.jpg --format webp --output images.zip
kittray image-compress --batch --input photo.png --format jpeg --output images.zip
kittray image-icon --input logo.png --set sizes=16,32,48,128,256 --output logo.ico
```

Repeated `--input` paths enable image ZIP batches; `--batch` also supports a one-file ZIP. The archive includes successful results and `report.json`. Partial or complete batch failure writes the archive and exits with code 2. JSON output mode returns one structured response containing the ZIP bytes and report. Batch mode requires regular file inputs.

## PDF tools

```sh
kittray pdf-pages merge --input a.pdf --input b.pdf --output combined.pdf
kittray pdf-pages extract --input document.pdf --set pages=1-3,5 --output selected.pdf
kittray pdf-images to-images --input document.pdf --set pages=1-3 --output pages.zip
kittray pdf-security encrypt --input document.pdf --new-password-file password.txt --output protected.pdf
kittray pdf-security decrypt --input protected.pdf --password-file password.txt --output decrypted.pdf
```

Repeat `--input` for merging or images-to-PDF. A single PDF may come from stdin. Password files are UTF-8; one trailing newline is removed. Output cannot overwrite an input or password file, including a hard link.
