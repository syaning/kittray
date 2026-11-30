# Local image tools

kittray includes image conversion, image compression, multi-size ICO generation, and the existing resize/crop/rotate tool. Inputs stay on the device. The graphical workbench supports multiple-file selection, drag-and-drop, sequential processing, per-file errors, original/result comparison, and individual or ZIP export. ZIP exports include `report.json` and collision-safe output names. Less frequent animation, metadata, and resize controls are grouped under Advanced options.

## Supported formats and rules

Inputs: PNG, JPEG/JPG, WebP, BMP, GIF, and ICO. Conversion/compression outputs: PNG, JPEG/JPG, lossless WebP, and BMP. Icon generation outputs ICO. File contents determine input format; renaming an extension does not perform a conversion.

- JPEG accepts quality 1–100 and a six-digit HEX background. BMP also uses the selected opaque background. `white` and `black` remain accepted for older CLI configurations.
- PNG supports `fast`, `default`, and `best` lossless compression. WebP output is lossless. Neither uses the JPEG quality setting. Output may be larger; actual sizes and warnings are shown.
- Width/height 0 keeps the original size. A single specified dimension derives the other proportionally. With two dimensions, keep-aspect fits inside the box; disabling it resizes exactly.
- Animated GIF, WebP, and PNG inputs require explicitly selecting first-frame extraction. Animation is never silently discarded. Preserving animation is outside this release.
- EXIF orientation is applied to pixels. EXIF is removed by default, including location data. Optional EXIF preservation is available for PNG, JPEG, and WebP; the orientation tag is normalized to prevent repeated rotation. Other ancillary metadata is not preserved.
- Embedded RGB or grayscale ICC profiles are converted to sRGB; supported output formats embed the resulting profile. Unsupported profiles, CMYK JPEGs, and high-bit-depth images are rejected explicitly. This release targets 8-bit sRGB output.
- ICO accepts 16, 32, 48, 64, 128, and 256 pixel sizes in one file. Contain mode pads proportionally with transparency or a custom background; cover mode center-crops.

## Limits and cancellation

Up to 100 files, 64 MiB per file, and 128 MiB of total input. A decoded image must fit within 16 million pixels and 8192 pixels per side. Each converted image is limited to 20 MiB; retained batch image results are limited to 120 MiB. The GUI processes one file at a time, previews only the selected item, and does not persist input files to content history.

Browser and desktop image batches use the shared Rust WASM worker, so cancellation can terminate active encoding. Other desktop tools continue using native IPC. The CLI uses the same Rust image rules natively. Canceling a GUI batch retains completed items; pending items are marked canceled.

## CLI

```sh
kittray image-convert --input photo.png --format jpeg --set 'background="#ffffff"' --set quality=85 --output photo.jpg
kittray image-compress --input photo.png --format png --set compression=best --output smaller.png
kittray image-convert --input animation.gif --set animation=first --output first-frame.png
kittray image-icon --input logo.png --set 'sizes=16,32,48,128,256' --set fit=contain --output logo.ico
kittray image-convert --input a.png --input b.jpg --format webp --output images.zip
kittray image-compress --batch --input photo.png --format jpeg --output images.zip
```

Repeated inputs enable ZIP batch output. `--batch` also allows a one-file ZIP. Batch mode does not accept stdin or text input. The ZIP contains successful conversions and a per-file JSON report. A partial or complete batch failure returns exit code 2 after writing the archive; `--output-mode json` returns one structured response containing the report and ZIP bytes. Existing output files require `--force`, and input paths can never be overwritten.

## Verification

Rust tests check actual pixel/alpha output, EXIF orientation and metadata, ICC handling, animation extraction, ICO directory contents, parameter errors, and archive constraints. CLI regressions open produced ZIPs using Python's independent ZIP reader. Browser regressions run both languages and cover partial failures, duplicate and Unicode names, archives, settings retention, cancellation, mobile layouts, and offline execution. Fixtures can be regenerated with `cargo run -p kittray-core --example image_fixtures > tests/fixtures/images.json`.
