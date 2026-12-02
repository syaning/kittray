---
title: Desktop app
description: The familiar workbench, with native clipboard and file dialogs.
---

The current desktop release targets **macOS on Apple Silicon**, with macOS 12 or later configured as the minimum version. Windows, Linux, and Intel Mac packages have not been published or verified in this release.

## Choose a package

The [download page](/download/) links only to files attached to a published GitHub release:

- **DMG:** an installation disk image containing `kittray.app` and an Applications shortcut.
- **App ZIP:** the same macOS application in a compressed archive.
- **CLI archive:** the separate command-line executable, which does not need the desktop app.

Download the matching `SHA256SUMS` file and compare the checksum of your archive before using it.

```sh
shasum -a 256 downloaded-file.dmg
```

## Signing status

The initial app is ad-hoc signed and is **not notarized with an Apple Developer ID**. macOS may display a security prompt. If your environment requires a notarized application, use the web app or build from source according to your organization's policies.

## What runs locally

Tauri hosts the shared interface and calls the native Rust core through IPC. Clipboard and save actions use native adapters. The app does not require Node.js, a local HTTP server, or an internet connection for tool computations.

The desktop app is not required to use the independent CLI or web application.

Image conversion, compression, and icon batches use the bundled Rust WASM worker so active encoding can be canceled. The shared interface supports previews and ZIP export; native save dialogs write the selected result. No image data is uploaded.

## PDF tools

PDF computations run in the bundled WASM worker for cancellation, while system save dialogs export PDF, image, text, and ZIP results. The standalone CLI uses the same PDF engines natively. No separate PDF renderer installation is required.
