---
title: Web & offline
description: A useful browser tab, with computation on your device.
---

Use the **Open web app** button in the navigation to enter the browser workbench. Choose a category, search for a tool, or open one from the [directory](/tools/).

## How computation works

The browser loads the React interface and a Rust WebAssembly module. Tool computations run in a Web Worker so that processing does not occupy the main interface thread. Text and file input are handled locally.

The website and application are separate static deployments. The project website does not load the tool runtime just to show a product page.

## Language selection

English is the default. Open **Settings** in the top bar and use **Interface language** to switch to Chinese. The app remembers your preference; an explicit `?lang=en` or `?lang=zh` in a link takes precedence. Website links pass their language to the tool app.

Switching language keeps your current tool, operation, input, parameters, favorites, and result. It does not rerun generators or rewrite user content. Outputs use the language selected when you run the tool.

## Appearance and personal tools

Settings also includes **Light** and **Dark** color themes, with an immediate preview and local persistence. Use Command/Ctrl + comma to open Settings, and Escape or the Close button to dismiss it. Both appearance and language preferences work offline.

All tools are available by default. Use **Favorites** for your personal list, or browse and search the full catalog when you need another tool. Changing preferences does not hide tools.

## Offline use

1. Open the app while online and allow it to finish loading.
2. Wait for the application resources to be cached by its service worker.
3. Reopen or refresh the cached app while offline.

An incomplete first load is not enough for offline use. Clearing browser site data removes the cache and local preferences. Browser storage policies may also evict cached resources.

## Files and exports

Import a file through the tool's input controls. Image tools read supported local image files. Copy text or export the resulting text or binary file using the output controls. A browser may request clipboard permission for copying; downloading a result does not upload the input.

## What is remembered

The app stores language, theme, favorite tool IDs, and recent tool IDs locally. Input drafts live only in the current session. Passwords and input content are not saved to a persistent history.

## Self-host the web archive

Extract the static web archive from [GitHub Releases](https://github.com/syaning/kittray/releases). On macOS, use `start-web.command`, or run:

```sh
python3 start.py
```

You can also use any HTTP(S) static server that serves WASM with the correct MIME type. Opening `index.html` with `file://` cannot initialize the app correctly. Remote service workers require HTTPS; localhost is supported for development.

## Image batches

Image conversion, compression, and icon generation accept multiple files or drag-and-drop. Files run sequentially; select an item to compare the original and result. Export one result or download a ZIP with `report.json`. Canceling keeps completed items. Animated inputs require explicit first-frame extraction. Image files are not saved as session drafts.

## PDF tools

The PDF category includes page management, images, text extraction, information, metadata, lossless optimization, and passwords. Import local files, adjust their order, preview selected pages, and export results. Split and multi-page image exports include a ZIP report. Files and passwords stay in this workbench session and are not stored as drafts. Computation remains local and works offline after the full app has been cached.
