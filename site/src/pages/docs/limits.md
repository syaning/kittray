---
layout: ../../layouts/Docs.astro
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

Image input supports PNG, JPEG, GIF, WebP, BMP, and ICO. GIF reads the first frame; animated output is not supported. WebP output is lossless, and the quality setting applies to JPEG.

Markdown previews sanitize HTML and remove scripts and remote media. Decimal expressions use a restricted parser and do not run arbitrary code.
