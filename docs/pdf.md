# Local PDF tools

The PDF category contains seven tools and 17 operations, available in the standalone Rust CLI, browser, and macOS application. Editing uses `lopdf`; rendering uses `hayro` with bundled standard font substitutes and CMaps. Neither production executable needs Python, Node.js, PDFium, or a local server. The graphical workbench runs PDF computations in the shared WASM worker so an active operation can be canceled.

## Tool map

| Tool | Operations |
| --- | --- |
| `pdf-pages` | Merge, split, extract, delete, reorder, reverse, rotate |
| `pdf-images` | Images to PDF, PDF pages to PNG/JPEG |
| `pdf-text` | Extract an existing text layer |
| `pdf-info` | Inspect page count, PDF version, metadata, boxes, rotation |
| `pdf-metadata` | Inspect, replace, clear Info and XMP metadata |
| `pdf-compress` | Lossless stream compression and unused-object pruning |
| `pdf-security` | AES-256 encryption and password-based decryption |

## Page selection and file order

Pages start at 1. Use `all`, `1-3,5`, or a descending range such as `3-1`. Repeated and out-of-range pages are rejected. Reorder must include every page once; delete must leave at least one page. Rotate adds a clockwise 90, 180, or 270 degrees to the existing inherited rotation.

Merge follows the input list order. The graphical interface provides move-up/down controls. Split groups the selected pages by `chunkSize` and exports a ZIP with a page-to-file report. Page restructuring materializes inherited resources, boxes, and rotation before building a new page tree. It does not preserve catalog-level bookmarks, tags, page labels, or named destinations, and refuses interactive AcroForms rather than discarding form fields. Rotation does not rebuild the page tree.

## Images and rendering

Images-to-PDF accepts PNG, JPEG, WebP, BMP, GIF, and ICO, following the image engine's orientation, color, bit-depth, and explicit animation rules. Each input becomes one PDF page. Choose A4, US Letter, or image-sized paper, margins in points, and resolution for image-sized pages. Aspect ratio and transparency are preserved.

PDF-to-images uses the selected page range and a white page background. One page exports a PNG/JPEG; multiple pages export a ZIP and `report.json`. The same renderer powers on-demand workbench previews. Embedded fonts and standard font substitutes are supported. PDFs with unembedded CJK fonts, unusual blend/knockout groups, or other unsupported graphics may render differently. Text extraction is not OCR; scanned pages may have no text, and extraction order depends on the PDF's internal structure.

## Passwords, metadata, and optimization

Provide the current password to open a protected PDF. Single-document edits and split outputs preserve existing encryption. Merge requires inputs to be decrypted first, so protection is not silently removed. `pdf-security decrypt` explicitly creates an unencrypted copy. Encryption uses AES-256, revision 6, an opening password, and an optional separate owner password; a random owner password is generated when omitted. This version does not add permission restrictions.

Passwords are kept in the workbench's current component state. They are not saved as drafts or included in result metadata, reports, or filenames. Clearing the workbench or leaving the tool removes them from that state. The CLI supports `--password-file` and `--new-password-file`; one trailing newline is removed, and password files cannot be overwritten as outputs.

Metadata editing replaces the Info dictionary and removes stale XMP; clearing removes both Info and XMP. This is not content redaction and does not remove visible text, annotations, attachments, or every identifying value. Any rewritten signed PDF loses the validity of its existing digital signatures.

Optimization preserves vectors, text, and image quality. It compresses eligible streams and prunes unreachable objects, without rasterizing or downsampling pages. Already optimized PDFs may not shrink; an unprotected original is returned unchanged when rewriting would be larger.

## Limits

- At most 50 input files, 32 MiB per file, and 64 MiB total input.
- Up to 1000 pages and 100000 parsed objects; merge also bounds the combined object count.
- Parser stream decompression is bounded at 64 MiB per stream; text extraction uses a 32 MiB stream bound and a 20 MiB text-output limit.
- At most 100 split parts or rendered pages per export, and 64 MiB total binary output.
- Rendering uses 36–300 DPI, at most 8192 pixels per side and 16 million output pixels per page. Limits are checked before allocating the output bitmap.

Inputs and generated results stay on the device. Files are processed as one operation; a failed merge does not export a partial document. Cancellation discards the active result and leaves input files available for another attempt. Resource limits do not make arbitrary PDF parsing instantaneous; complex documents may take longer.

## CLI examples

```sh
kittray pdf-pages merge --input a.pdf --input b.pdf --output combined.pdf
kittray pdf-pages split --input document.pdf --set chunkSize=5 --output parts.zip
kittray pdf-pages extract --input document.pdf --set pages=1-3,5 --output selected.pdf
kittray pdf-pages delete --input document.pdf --set pages=2 --output remaining.pdf
kittray pdf-pages reorder --input document.pdf --set pages=3,1,2 --output reordered.pdf
kittray pdf-pages rotate --input document.pdf --set pages=all --set angle=90 --output rotated.pdf
kittray pdf-images to-pdf --input photo.png --input scan.jpg --set paper=a4 --output album.pdf
kittray pdf-images to-images --input document.pdf --set pages=1-3 --format png --output pages.zip
kittray pdf-text --input document.pdf --set pages=all --output text.txt
kittray pdf-info --input document.pdf
kittray pdf-metadata edit --input document.pdf --set 'title="Quarterly report"' --output report.pdf
kittray pdf-metadata clear --input document.pdf --output clean-metadata.pdf
kittray pdf-compress --input document.pdf --output optimized.pdf
kittray pdf-security encrypt --input document.pdf --new-password-file password.txt --output protected.pdf
kittray pdf-security decrypt --input protected.pdf --password-file password.txt --output decrypted.pdf
```

A single input may also come from stdin, using `--input -` or a pipe. Existing output files require `--force`, and input files may never be overwritten. `--output-mode json` returns the existing structured response contract with binary bytes encoded as Base64.

## Verification and fixtures

The Rust suite checks page content and order, inherited rotation, rendered pixels, metadata Unicode, encryption persistence and revision, image round trips, invalid selections, and form rejection. Browser regressions exercise both languages, file ordering, previews, downloads, encryption, password retention boundaries, mobile layouts, cancellation, and offline use. An independent `pypdf` reader verifies downloaded PDFs; Poppler is used for local visual verification.

Install development-only PDF test dependencies with `python3 -m pip install -r tests/requirements-pdf.txt`; set `PDF_TEST_PYTHON` if a separate Python environment is used. The production app does not depend on Python. Regenerate shared demo files with `cargo run -p kittray-core --example pdf_fixtures > shared/fixtures/pdf.json`, then regenerate semantic vectors.

OCR, Office conversion, form filling, signature creation/validation, true redaction, repair guarantees, and lossy PDF image downsampling are outside this release.
