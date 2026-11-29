---
layout: ../../layouts/Docs.astro
title: Web & offline
description: A useful browser tab, with computation on your device.
---

Use the **Open web app** button in the navigation to enter the browser workbench. Choose a category, search for a tool, or open one from the [directory](/tools/).

## How computation works

The browser loads the React interface and a Rust WebAssembly module. Tool computations run in a Web Worker so that processing does not occupy the main interface thread. Text and file input are handled locally.

The website and application are separate static deployments. The project website does not load the tool runtime just to show a product page.

## Offline use

1. Open the app while online and allow it to finish loading.
2. Wait for the application resources to be cached by its service worker.
3. Reopen or refresh the cached app while offline.

An incomplete first load is not enough for offline use. Clearing browser site data removes the cache and local preferences. Browser storage policies may also evict cached resources.

## Files and exports

Import a file through the tool's input controls. Image tools read supported local image files. Copy text or export the resulting text or binary file using the output controls. A browser may request clipboard permission for copying; downloading a result does not upload the input.

## What is remembered

The app stores theme, favorite tool IDs, and recent tool IDs locally. Input drafts live only in the current session. Passwords and input content are not saved to a persistent history.

## Self-host the web archive

Extract the static web archive from [GitHub Releases](https://github.com/syaning/kittray/releases). On macOS, use `start-web.command`, or run:

```sh
python3 start.py
```

You can also use any HTTP(S) static server that serves WASM with the correct MIME type. Opening `index.html` with `file://` cannot initialize the app correctly. Remote service workers require HTTPS; localhost is supported for development.
