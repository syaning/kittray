//! Local PDF operations shared by native and WASM adapters.
use crate::*;
use lopdf::{
    content::{Content, Operation},
    dictionary, Dictionary, Document, LoadOptions, Object, ObjectId, Stream,
};
use std::collections::{BTreeMap, HashSet};

const MIB: usize = 1024 * 1024;
const MAX_PAGES: usize = 1000;
const MAX_OUTPUT: usize = 64 * MIB;

fn integer(r: &Request, key: &str, default: i64) -> Result<i64> {
    match r.options.get(key) {
        None => Ok(default),
        Some(Value::Number(n)) if n.as_i64().is_some() => Ok(n.as_i64().unwrap()),
        Some(Value::String(s)) => s
            .parse()
            .map_err(|_| anyhow::anyhow!("PDF numeric options must be whole numbers")),
        _ => bail!("PDF numeric options must be whole numbers"),
    }
}

fn input_files(r: &Request) -> Result<Vec<Vec<u8>>> {
    let files = if let Some(files) = r.options.get("files").and_then(Value::as_array) {
        if files.is_empty() || files.len() > 50 {
            bail!("PDF tools accept 1–50 input files")
        }
        files
            .iter()
            .map(|file| {
                let encoded = file
                    .get("bytes")
                    .and_then(Value::as_str)
                    .ok_or_else(|| anyhow::anyhow!("Missing PDF input bytes"))?;
                if encoded.len() > 45 * MIB {
                    bail!("PDF inputs are limited to 32 MiB per file and 64 MiB in total")
                }
                Ok(base64::engine::general_purpose::STANDARD.decode(encoded)?)
            })
            .collect::<Result<Vec<_>>>()?
    } else {
        vec![r.bytes()?]
    };
    if files.iter().any(|f| f.len() > 32 * MIB)
        || files.iter().map(Vec::len).sum::<usize>() > 64 * MIB
    {
        bail!("PDF inputs are limited to 32 MiB per file and 64 MiB in total")
    }
    Ok(files)
}
fn load(bytes: &[u8], password: &str) -> Result<Document> {
    if !bytes.windows(5).take(1024).any(|w| w == b"%PDF-") {
        bail!("Choose a valid PDF file")
    }
    let doc = Document::load_mem_with_options(
        bytes,
        LoadOptions {
            password: Some(password.into()),
            max_decompressed_size: Some(64 * MIB),
            ..Default::default()
        },
    )
    .map_err(|_| anyhow::anyhow!("Unable to open PDF; check the file and its password"))?;
    if doc.is_encrypted() {
        bail!("PDF password is required or incorrect")
    }
    if doc.objects.len() > 100_000
        || doc.get_pages().is_empty()
        || doc.get_pages().len() > MAX_PAGES
    {
        bail!("PDFs must contain 1–1000 pages and at most 100000 objects")
    }
    Ok(doc)
}
pub fn pages(spec: &str, count: usize) -> Result<Vec<u32>> {
    if spec.trim().is_empty() || spec.trim() == "all" {
        return Ok((1..=count as u32).collect());
    }
    if spec.len() > 10000 {
        bail!("Page selection is too long")
    }
    let mut out = vec![];
    let mut seen = HashSet::new();
    for part in spec.split(',') {
        let range = part
            .trim()
            .split('-')
            .map(|v| v.trim().parse::<u32>())
            .collect::<std::result::Result<Vec<_>, _>>()
            .map_err(|_| anyhow::anyhow!("Use page numbers and ranges such as 1-3,5 or all"))?;
        if range.is_empty()
            || range.len() > 2
            || range.iter().any(|n| *n == 0 || *n as usize > count)
        {
            bail!("Page selection contains an out-of-range page")
        }
        let start = range[0];
        let end = *range.last().unwrap();
        let selected: Vec<_> = if start <= end {
            (start..=end).collect()
        } else {
            (end..=start).rev().collect()
        };
        for n in selected {
            if !seen.insert(n) {
                bail!("Page selection must not contain duplicate pages")
            }
            out.push(n);
        }
    }
    Ok(out)
}
fn inherited(doc: &Document, id: ObjectId, key: &[u8]) -> Result<Option<Object>> {
    let mut current = id;
    let mut visited = HashSet::new();
    for _ in 0..128 {
        if !visited.insert(current) {
            bail!("Invalid PDF page tree")
        }
        let dict = doc.get_dictionary(current)?;
        if let Ok(value) = dict.get(key) {
            return Ok(Some(value.clone()));
        }
        match dict.get(b"Parent").and_then(Object::as_reference) {
            Ok(parent) => current = parent,
            Err(_) => return Ok(None),
        }
    }
    bail!("Invalid PDF page tree")
}
fn flatten(doc: &mut Document, id: ObjectId) -> Result<()> {
    for key in [
        b"Resources".as_slice(),
        b"MediaBox",
        b"CropBox",
        b"Rotate",
        b"BleedBox",
        b"TrimBox",
        b"ArtBox",
        b"UserUnit",
    ] {
        if let Some(value) = inherited(doc, id, key)? {
            doc.get_object_mut(id)?.as_dict_mut()?.set(key, value);
        }
    }
    Ok(())
}
fn check_page_edit(doc: &Document) -> Result<()> {
    if doc.catalog()?.has(b"AcroForm") {
        bail!("Page editing of interactive forms is not supported; use a flattened PDF")
    }
    Ok(())
}
fn select(doc: &mut Document, selected: &[u32]) -> Result<()> {
    if selected.is_empty() {
        bail!("A PDF must retain at least one page")
    }
    check_page_edit(doc)?;
    let original = doc.get_pages();
    let root = doc.new_object_id();
    let mut kids = vec![];
    for n in selected {
        let id = original[n];
        flatten(doc, id)?;
        doc.get_object_mut(id)?.as_dict_mut()?.set("Parent", root);
        kids.push(Object::Reference(id));
    }
    doc.objects.insert(
        root,
        dictionary! {"Type"=>"Pages", "Kids"=>kids, "Count"=>selected.len() as i64}.into(),
    );
    let catalog = doc.catalog_mut()?;
    catalog.set("Pages", root);
    for key in [
        b"Outlines".as_slice(),
        b"PageLabels",
        b"StructTreeRoot",
        b"MarkInfo",
        b"OpenAction",
        b"Names",
        b"Dests",
    ] {
        catalog.remove(key);
    }
    doc.prune_objects();
    Ok(())
}
fn save(mut doc: Document, preserve_encryption: bool) -> Result<Vec<u8>> {
    doc.prune_objects();
    doc.compress();
    if preserve_encryption {
        if let Some(state) = doc.encryption_state.clone() {
            doc.encrypt(&state)?;
        }
    }
    let mut bytes = vec![];
    doc.save_to(&mut bytes)?;
    if bytes.len() > MAX_OUTPUT {
        bail!("PDF output exceeds the 64 MiB limit")
    }
    Ok(bytes)
}
fn pdf_output(bytes: &[u8], page_count: usize, input_bytes: usize) -> Output {
    let mut output = Output::binary(bytes, "application/pdf", "kittray.pdf");
    output.data =
        Some(json!({"pages":page_count,"inputBytes":input_bytes,"outputBytes":bytes.len()}));
    output
}
fn archive(entries: Vec<(String, Vec<u8>)>, report: Value) -> Result<Output> {
    let mut entries = entries;
    if entries.iter().map(|(_, v)| v.len()).sum::<usize>() > MAX_OUTPUT {
        bail!("PDF output exceeds the 64 MiB limit")
    }
    entries.push(("report.json".into(), serde_json::to_vec_pretty(&report)?));
    let bytes = crate::archive::store_zip(entries)?;
    if bytes.len() > MAX_OUTPUT {
        bail!("PDF output exceeds the 64 MiB limit")
    }
    let mut o = Output::binary(&bytes, "application/zip", "kittray-pdf.zip");
    o.data = Some(report);
    Ok(o)
}
fn text_value(value: &Object) -> String {
    lopdf::decode_text_string(value).unwrap_or_else(|_| format!("{value:?}"))
}
fn metadata(doc: &Document) -> Value {
    let mut result = serde_json::Map::new();
    if let Ok(info) = doc
        .trailer
        .get(b"Info")
        .and_then(|v| doc.dereference(v))
        .and_then(|(_, v)| v.as_dict())
    {
        for (key, value) in info.iter() {
            result.insert(
                String::from_utf8_lossy(key).into_owned(),
                Value::String(text_value(value)),
            );
        }
    }
    Value::Object(result)
}
fn pdf_string(value: &str) -> Object {
    let mut bytes = vec![0xfe, 0xff];
    for n in value.encode_utf16() {
        bytes.extend(n.to_be_bytes());
    }
    Object::String(bytes, lopdf::StringFormat::Hexadecimal)
}
fn image_pdf(r: &Request, files: &[Vec<u8>]) -> Result<Output> {
    let mut doc = Document::with_version("1.7");
    let root = doc.new_object_id();
    let mut kids = vec![];
    let margin = integer(r, "margin", 24)? as f64;
    if !(0.0..=144.0).contains(&margin) {
        bail!("PDF page margin must be 0–144 points")
    }
    let dpi = integer(r, "dpi", 96)?;
    if !(36..=300).contains(&dpi) {
        bail!("PDF image resolution must be 36–300 DPI")
    }
    for bytes in files {
        let mut request = r.clone();
        request.bytes = Some(base64::engine::general_purpose::STANDARD.encode(bytes));
        let img = crate::images::decode(&request)?.image.to_rgba8();
        let (w, h) = img.dimensions();
        let (pw, ph) = match r.s("paper", "a4") {
            "a4" => (595.276, 841.89),
            "letter" => (612.0, 792.0),
            "image" => (
                w as f64 * 72.0 / dpi as f64 + margin * 2.0,
                h as f64 * 72.0 / dpi as f64 + margin * 2.0,
            ),
            _ => bail!("PDF paper must be a4, letter, or image"),
        };
        if pw > 14400.0 || ph > 14400.0 {
            bail!("PDF page dimensions exceed the supported limit")
        }
        let scale = ((pw - 2.0 * margin) / w as f64).min((ph - 2.0 * margin) / h as f64);
        let (dw, dh) = (w as f64 * scale, h as f64 * scale);
        let mut rgb = Vec::with_capacity(w as usize * h as usize * 3);
        let mut alpha = Vec::with_capacity(w as usize * h as usize);
        for p in img.pixels() {
            rgb.extend(&p.0[..3]);
            alpha.push(p[3]);
        }
        let mut mask = Stream::new(
            dictionary! {"Type"=>"XObject","Subtype"=>"Image","Width"=>w as i64,"Height"=>h as i64,"ColorSpace"=>"DeviceGray","BitsPerComponent"=>8},
            alpha,
        );
        mask.compress()?;
        let mask = doc.add_object(mask);
        let mut image = Stream::new(
            dictionary! {"Type"=>"XObject","Subtype"=>"Image","Width"=>w as i64,"Height"=>h as i64,"ColorSpace"=>"DeviceRGB","BitsPerComponent"=>8,"SMask"=>mask},
            rgb,
        );
        image.compress()?;
        let image = doc.add_object(image);
        let content = Content {
            operations: vec![
                Operation::new("q", vec![]),
                Operation::new(
                    "cm",
                    vec![
                        dw.into(),
                        0.into(),
                        0.into(),
                        dh.into(),
                        ((pw - dw) / 2.0).into(),
                        ((ph - dh) / 2.0).into(),
                    ],
                ),
                Operation::new("Do", vec![Object::Name(b"Image".to_vec())]),
                Operation::new("Q", vec![]),
            ],
        }
        .encode()?;
        let content = doc.add_object(Stream::new(dictionary! {}, content));
        let page=doc.add_object(dictionary!{"Type"=>"Page","Parent"=>root,"MediaBox"=>vec![0.into(),0.into(),pw.into(),ph.into()],"Resources"=>dictionary!{"XObject"=>dictionary!{"Image"=>image}},"Contents"=>content});
        kids.push(page.into());
    }
    doc.objects.insert(
        root,
        dictionary! {"Type"=>"Pages","Kids"=>kids,"Count"=>files.len() as i64}.into(),
    );
    let catalog = doc.add_object(dictionary! {"Type"=>"Catalog","Pages"=>root});
    doc.trailer.set("Root", catalog);
    let bytes = save(doc, false)?;
    Ok(pdf_output(
        &bytes,
        files.len(),
        files.iter().map(Vec::len).sum(),
    ))
}
fn render(r: &Request, bytes: &[u8], selected: &[u32]) -> Result<Output> {
    use hayro::{
        hayro_interpret::InterpreterSettings, hayro_syntax::Pdf, PixmapSettings, RenderCache,
        RenderSettings,
    };
    if selected.len() > 100 {
        bail!("Export at most 100 PDF pages at a time")
    }
    let dpi = integer(r, "dpi", 96)?;
    if !(36..=300).contains(&dpi) {
        bail!("PDF image resolution must be 36–300 DPI")
    }
    let pdf = Pdf::new_with_password(bytes.to_vec(), r.s("password", ""))
        .map_err(|_| anyhow::anyhow!("Unable to render this PDF"))?;
    let scale = dpi as f32 / 72.0;
    let settings = PixmapSettings {
        x_scale: scale,
        y_scale: scale,
        bg_color: hayro::vello_cpu::color::palette::css::WHITE,
        ..Default::default()
    };
    let mut entries = vec![];
    let mut sizes = vec![];
    let mut total = 0;
    let format = r.s("format", "png");
    if !["png", "jpeg"].contains(&format) {
        bail!("PDF image export supports png or jpeg")
    }
    for n in selected {
        let page = &pdf.pages()[*n as usize - 1];
        let (w, h) = page.render_dimensions();
        let (w, h) = ((w * scale).floor(), (h * scale).floor());
        if !w.is_finite()
            || !h.is_finite()
            || w < 1.0
            || h < 1.0
            || w > 8192.0
            || h > 8192.0
            || w * h > 16_000_000.0
        {
            bail!("Rendered PDF pages must fit within 16 million pixels and 8192 pixels per side")
        }
        let cache = RenderCache::new();
        let rendered = hayro::render(
            page,
            &cache,
            &InterpreterSettings::default(),
            &RenderSettings::default(),
            &settings,
        );
        let (w, h) = (rendered.width(), rendered.height());
        let png = rendered
            .into_png()
            .map_err(|_| anyhow::anyhow!("Unable to encode the PDF page image"))?;
        let data = if format == "jpeg" {
            let img = image::load_from_memory(&png)?.to_rgb8();
            let mut data = vec![];
            let q = integer(r, "quality", 90)?;
            if !(1..=100).contains(&q) {
                bail!("JPEG quality must be 1–100")
            }
            image::codecs::jpeg::JpegEncoder::new_with_quality(&mut data, q as u8)
                .encode_image(&image::DynamicImage::ImageRgb8(img))?;
            data
        } else {
            png
        };
        total += data.len();
        if total > MAX_OUTPUT {
            bail!("PDF output exceeds the 64 MiB limit")
        }
        let name = format!(
            "page-{n:04}.{}",
            if format == "jpeg" { "jpg" } else { "png" }
        );
        sizes.push(json!({"page":n,"width":w as u32,"height":h as u32,"name":name}));
        entries.push((name, data));
    }
    if entries.len() == 1 {
        let (name, data) = entries.pop().unwrap();
        let mut o = Output::binary(
            &data,
            if format == "jpeg" {
                "image/jpeg"
            } else {
                "image/png"
            },
            &name,
        );
        o.data = Some(json!({"pages":sizes}));
        Ok(o)
    } else {
        archive(entries, json!({"pages":sizes,"dpi":dpi,"format":format}))
    }
}
pub fn run(r: &Request) -> Result<Output> {
    let files = input_files(r)?;
    let input_bytes = files.iter().map(Vec::len).sum();
    let operation = op(
        r,
        match r.tool.as_str() {
            "pdf-pages" => "merge",
            "pdf-images" => "to-pdf",
            "pdf-text" => "extract",
            "pdf-metadata" | "pdf-info" => "inspect",
            "pdf-compress" => "optimize",
            _ => "encrypt",
        },
    );
    if r.tool == "pdf-images" && operation == "to-pdf" {
        return image_pdf(r, &files);
    }
    if r.tool == "pdf-pages" && operation == "merge" {
        if files.len() < 2 {
            bail!("Choose at least two PDFs to merge")
        }
        let mut output = Document::with_version("1.7");
        let root = output.new_object_id();
        let mut kids = vec![];
        for bytes in &files {
            let mut doc = load(bytes, r.s("password", ""))?;
            check_page_edit(&doc)?;
            if doc.was_encrypted() {
                bail!("Decrypt protected inputs before merging PDFs")
            }
            doc.renumber_objects_with(output.max_id + 1);
            for (_, id) in doc.get_pages() {
                flatten(&mut doc, id)?;
                doc.get_object_mut(id)?.as_dict_mut()?.set("Parent", root);
                kids.push(Object::Reference(id));
            }
            if output.objects.len() + doc.objects.len() > 100_000 {
                bail!("PDFs must contain 1–1000 pages and at most 100000 objects")
            }
            output.max_id = doc.max_id;
            output.objects.extend(doc.objects);
        }
        if kids.len() > MAX_PAGES {
            bail!("PDFs must contain 1–1000 pages and at most 100000 objects")
        }
        let count = kids.len();
        output.objects.insert(
            root,
            dictionary! {"Type"=>"Pages","Kids"=>kids,"Count"=>count as i64}.into(),
        );
        let catalog = output.add_object(dictionary! {"Type"=>"Catalog","Pages"=>root});
        output.trailer.set("Root", catalog);
        return Ok(pdf_output(&save(output, false)?, count, input_bytes));
    }
    if files.len() != 1 {
        bail!("This PDF operation requires exactly one input file")
    }
    let mut doc = load(&files[0], r.s("password", ""))?;
    let count = doc.get_pages().len();
    let selected = pages(r.s("pages", "all"), count)?;
    match (r.tool.as_str(), operation) {
        ("pdf-info", "inspect") => {
            let mut page_info = vec![];
            for (n, id) in doc.get_pages() {
                page_info.push(json!({"page":n,"mediaBox":inherited(&doc,id,b"MediaBox")?.map(|v|format!("{v:?}")),"rotation":inherited(&doc,id,b"Rotate")?.and_then(|v|v.as_i64().ok()).unwrap_or(0)}));
            }
            Ok(Output::json(
                json!({"version":doc.version,"pages":count,"inputBytes":input_bytes,"encrypted":doc.was_encrypted(),"objects":doc.objects.len(),"metadata":metadata(&doc),"pageInfo":page_info}),
            ))
        }
        ("pdf-metadata", "inspect") => Ok(Output::json(metadata(&doc))),
        ("pdf-metadata", "edit" | "clear") => {
            doc.trailer.remove(b"Info");
            doc.catalog_mut()?.remove(b"Metadata");
            if operation == "edit" {
                let mut info = Dictionary::new();
                for (key, field) in [
                    ("Title", "title"),
                    ("Author", "author"),
                    ("Subject", "subject"),
                    ("Keywords", "keywords"),
                ] {
                    let value = r.s(field, "");
                    if value.len() > 4096 {
                        bail!("PDF metadata fields are limited to 4096 bytes")
                    }
                    if !value.is_empty() {
                        info.set(key, pdf_string(value));
                    }
                }
                let id = doc.add_object(info);
                doc.trailer.set("Info", id);
            }
            Ok(pdf_output(&save(doc, true)?, count, input_bytes))
        }
        ("pdf-text", "extract") => {
            let text = doc.extract_text_with_limit(&selected, 32 * MIB)?;
            if text.len() > 20 * MIB {
                bail!("Output exceeds the 20 MiB limit")
            }
            let empty = text.trim().is_empty();
            let mut o = Output::text(text);
            o.file_name = Some("kittray-pdf.txt".into());
            o.data = Some(json!({"pages":selected,"empty":empty}));
            Ok(o)
        }
        ("pdf-images", "to-images") => render(r, &files[0], &selected),
        ("pdf-pages", "split") => {
            let chunk = integer(r, "chunkSize", 1)?;
            if !(1..=1000).contains(&chunk) {
                bail!("Split size must be 1–1000 pages")
            }
            if selected.len().div_ceil(chunk as usize) > 100 {
                bail!("Export at most 100 PDF parts at a time")
            }
            let mut entries = vec![];
            let mut parts = vec![];
            let mut total = 0;
            for (index, group) in selected.chunks(chunk as usize).enumerate() {
                let mut part = doc.clone();
                select(&mut part, group)?;
                let data = save(part, true)?;
                total += data.len();
                if total > MAX_OUTPUT {
                    bail!("PDF output exceeds the 64 MiB limit")
                }
                let name = format!("part-{:03}.pdf", index + 1);
                parts.push(json!({"name":name,"pages":group}));
                entries.push((name, data));
            }
            archive(entries, json!({"parts":parts,"sourcePages":count}))
        }
        ("pdf-pages", "extract" | "delete" | "reorder" | "reverse") => {
            let selected = match operation {
                "delete" => (1..=count as u32)
                    .filter(|n| !selected.contains(n))
                    .collect(),
                "reverse" => (1..=count as u32).rev().collect(),
                "reorder" if selected.len() != count => {
                    bail!("Reordering must include every page exactly once")
                }
                _ => selected,
            };
            select(&mut doc, &selected)?;
            Ok(pdf_output(&save(doc, true)?, selected.len(), input_bytes))
        }
        ("pdf-pages", "rotate") => {
            let angle = integer(r, "angle", 90)?;
            if ![90, 180, 270].contains(&angle) {
                bail!("PDF rotation must be 90, 180, or 270 degrees")
            }
            let ids = doc.get_pages();
            for n in selected {
                let id = ids[&n];
                let existing = inherited(&doc, id, b"Rotate")?
                    .and_then(|v| v.as_i64().ok())
                    .unwrap_or(0);
                doc.get_object_mut(id)?
                    .as_dict_mut()?
                    .set("Rotate", (existing + angle).rem_euclid(360));
            }
            Ok(pdf_output(&save(doc, true)?, count, input_bytes))
        }
        ("pdf-compress", "optimize") => {
            let protected = doc.was_encrypted();
            let data = save(doc, true)?;
            let optimized = data.len() < input_bytes;
            let mut output = if !optimized && !protected {
                pdf_output(&files[0], count, input_bytes)
            } else {
                pdf_output(&data, count, input_bytes)
            };
            output.data.as_mut().unwrap()["optimized"] = json!(optimized);
            Ok(output)
        }
        ("pdf-security", "decrypt") => {
            if !doc.was_encrypted() {
                bail!("The PDF is not password protected")
            }
            Ok(pdf_output(&save(doc, false)?, count, input_bytes))
        }
        ("pdf-security", "encrypt") => {
            use lopdf::{
                encryption::crypt_filters::{Aes256CryptFilter, CryptFilter},
                EncryptionState, EncryptionVersion, Permissions,
            };
            use rand::RngCore;
            use std::sync::Arc;
            let password = r.s("newPassword", "");
            if password.is_empty() || password.len() > 127 || r.s("ownerPassword", "").len() > 127 {
                bail!("New PDF passwords must contain 1–127 UTF-8 bytes")
            }
            let mut key = [0u8; 32];
            rand::thread_rng().fill_bytes(&mut key);
            let owner = if r.s("ownerPassword", "").is_empty() {
                hex::encode(key)
            } else {
                r.s("ownerPassword", "").into()
            };
            let state = EncryptionState::try_from(EncryptionVersion::V5 {
                encrypt_metadata: true,
                crypt_filters: BTreeMap::from([(
                    b"StdCF".to_vec(),
                    Arc::new(Aes256CryptFilter) as Arc<dyn CryptFilter>,
                )]),
                file_encryption_key: &key,
                stream_filter: b"StdCF".to_vec(),
                string_filter: b"StdCF".to_vec(),
                owner_password: &owner,
                user_password: password,
                permissions: Permissions::all(),
            })?;
            doc.prune_objects();
            doc.compress();
            doc.encryption_state = None;
            doc.encrypt(&state)?;
            let mut data = vec![];
            doc.save_to(&mut data)?;
            if data.len() > MAX_OUTPUT {
                bail!("PDF output exceeds the 64 MiB limit")
            }
            Ok(pdf_output(&data, count, input_bytes))
        }
        _ => Err(unsupported(r)),
    }
}
pub(crate) fn warnings(r: &Request, o: &Output) -> Vec<String> {
    let mut warnings = vec![];
    if r.tool == "pdf-text" && o.data.as_ref().is_some_and(|v| v["empty"] == true) {
        warnings.push("No text layer found; scanned pages require OCR, which is not included")
    }
    if r.tool == "pdf-compress" && o.data.as_ref().is_some_and(|v| v["optimized"] == false) {
        warnings.push("Lossless optimization did not reduce the file size")
    }
    if r.tool == "pdf-pages"
        && ["merge", "split", "extract", "delete", "reorder", "reverse"].contains(&op(r, "merge"))
    {
        warnings.push("Page restructuring does not preserve bookmarks, tags, or named destinations")
    }
    warnings
        .into_iter()
        .map(|s| i18n::message(&r.locale, s))
        .collect()
}

/// Deterministic two-page example used by all adapter regressions.
pub fn sample_document() -> Vec<u8> {
    let mut doc = Document::with_version("1.7");
    let root = doc.new_object_id();
    let font =
        doc.add_object(dictionary! {"Type"=>"Font","Subtype"=>"Type1","BaseFont"=>"Helvetica"});
    let mut kids = vec![];
    for (index, label) in ["First page: kittray PDF", "Second page: local tools"]
        .iter()
        .enumerate()
    {
        let content = Content {
            operations: vec![
                Operation::new(
                    "rg",
                    vec![
                        (if index == 0 { 1.0 } else { 0.0 }).into(),
                        0.into(),
                        (if index == 0 { 0.0 } else { 1.0 }).into(),
                    ],
                ),
                Operation::new("re", vec![20.into(), 20.into(), 80.into(), 60.into()]),
                Operation::new("f", vec![]),
                Operation::new("BT", vec![]),
                Operation::new("Tf", vec![Object::Name(b"F1".to_vec()), 18.into()]),
                Operation::new("Td", vec![20.into(), 160.into()]),
                Operation::new("Tj", vec![Object::string_literal(*label)]),
                Operation::new("ET", vec![]),
            ],
        }
        .encode()
        .unwrap();
        let stream = doc.add_object(Stream::new(dictionary! {}, content));
        let page=doc.add_object(dictionary!{"Type"=>"Page","Parent"=>root,"MediaBox"=>vec![0.into(),0.into(),240.into(),200.into()],"Resources"=>dictionary!{"Font"=>dictionary!{"F1"=>font}},"Contents"=>stream});
        kids.push(page.into());
    }
    doc.objects.insert(
        root,
        dictionary! {"Type"=>"Pages","Kids"=>kids,"Count"=>2}.into(),
    );
    let catalog = doc.add_object(dictionary! {"Type"=>"Catalog","Pages"=>root});
    doc.trailer.set("Root", catalog);
    let info = doc.add_object(
        dictionary! {"Title"=>pdf_string("kittray PDF example"),"Author"=>pdf_string("kittray")},
    );
    doc.trailer.set("Info", info);
    save(doc, false).unwrap()
}
