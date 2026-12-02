---
title: Getting started
description: A quick introduction to your everyday workbench.
---

kittray is a local-first toolbox for development and everyday office tasks. It includes 55 tools across 11 categories, from JSON and timestamps to QR codes, text cleanup, and decimal calculations.

## Choose your workbench

- **Web:** open the web app from the navigation. No installation is required. Tool computation runs in your browser using WebAssembly.
- **CLI:** download a standalone executable from the [downloads page](/download/), or build it from source. Use files, pipes, and shell scripts.
- **Desktop:** use the macOS application for the shared interface with native copy and save dialogs.

All three share the same Rust computation core. You do not need to run the desktop application to use the CLI or web app.

## Try your first tool

1. Open the [tool directory](/tools/) and choose JSON formatter.
2. Follow the link to the web tool.
3. Paste a JSON document, or load the built-in example.
4. Choose the format operation and run the tool.
5. Copy or export the result.

The website and app support English and Chinese, with English as the default. The language selector keeps your current page or tool. Tool and operation IDs are the same in every language.

## Keep it local

Text and file inputs stay on your device. The web app downloads its application assets normally, but does not upload tool input. The CLI and desktop app work offline. After the web app has fully loaded and cached its resources, it can also work offline.

Read the [privacy explanation](/privacy/) for storage details, or see [behavior and limits](/docs/limits/) before processing large or precision-sensitive data.

## Explore further

- [Command-line usage](/docs/cli/)
- [Web app and offline use](/docs/web/)
- [Desktop packages](/docs/desktop/)
- [All tools](/tools/)
