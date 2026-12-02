---
title: Behavior & limits
description: Explicit rules for precision, formats, and larger inputs.
---

kittray checks bounds and reports unsupported cases instead of silently changing data to make an operation succeed.

## Common limits

| Area                   | Limit                                                |
| ---------------------- | ---------------------------------------------------- |
| Complete request input | 64 MiB                                               |
| Text response          | 20 MiB                                               |
| JSON tree preview      | 1 MiB                                                |
| Text diff              | 256 KiB, 4,000 lines, 4,096 bytes per line           |
| Regex                  | 8 KiB pattern and 5 MiB input, with bounded captures |
| CSV / line tools       | 100,000 rows or lines                                |
| Barcode text           | 128 bytes                                            |
| Image resize output    | Dimensions up to 8,192 and at most 16 million pixels |
| Cron preview           | 100 occurrences                                      |

Individual tool options may have tighter limits. Streaming CLI operations do not need to put a whole file into one request.

## Structured data

JSON rejects duplicate keys and preserves number precision. JSON Pointer paths use the form `/users/0/name`. Converting to YAML or TOML fails when the target cannot preserve a value. CSV fields are strings; nested values cannot be exported as flat CSV cells without a deliberate mapping.

## Date and time

Time-zone rules are bundled through `chrono-tz`. The CLI defaults to UTC; the graphical interface can choose a zone. Daylight-saving ambiguities require a choice, nonexistent local times are rejected, and leap-second input is not supported.

Cron supports explicit five-, six-, and seven-field dialects. Five / six fields use Unix weekday numbering and OR day matching. The seven-field mode includes a year, uses weekdays 1–7, and uses AND day matching. Full Quartz extensions are not implemented.

## Encodings and security-sensitive formats

Base64 is encoding, not encryption. MD5 is included for legacy compatibility. JWT inspection decodes content and does not verify signatures. Regular expressions use Rust regex without lookaround or backreferences.

## Images and previews

Image input supports PNG, JPEG, GIF, WebP, BMP, and ICO. Conversion, compression, and icon generation reject animations unless first-frame extraction is explicitly selected. WebP output is lossless; quality applies to JPEG, while PNG uses lossless compression modes. EXIF orientation is applied before export. EXIF is removed by default; RGB/grayscale ICC profiles are converted to sRGB. CMYK, high-bit-depth images, and unsupported color profiles are rejected.

Image batches accept up to 100 files: 64 MiB per file, 128 MiB total input, 16 million pixels and 8192 pixels per side, 20 MiB per converted image, and 120 MiB retained results. Files run sequentially. Partial failures preserve successful results and appear in the ZIP report.

Markdown previews sanitize HTML and remove scripts and remote media. Decimal expressions use a restricted parser and do not run arbitrary code.

## PDF tools

PDF tools accept up to 50 files, 32 MiB per file, 64 MiB total, 1000 pages, and 100000 objects. Exports are limited to 64 MiB; splitting or rendering produces at most 100 files. Rendering supports 36–300 DPI, 8192 pixels per side, and 16 million output pixels per page.

Page restructuring does not preserve bookmarks, tags, or named destinations and refuses interactive forms. Rewriting signed PDFs invalidates signatures. Metadata clearing removes Info and XMP, not visible content or all personal data. Text extraction is not OCR. Lossless optimization may not shrink an already optimized file. Some advanced graphics and unembedded CJK fonts may render differently. Single-document edits preserve encryption; merging requires decrypted inputs.
