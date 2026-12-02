use base64::Engine;
use kittray_core::{execute, pdf::sample_document, Request, Response};
use lopdf::{Document, Object};
use serde_json::{json, Value};

fn run(tool: &str, operation: &str, bytes: &[u8], options: Value) -> Response {
    execute(serde_json::from_value::<Request>(json!({"tool":tool,"op":operation,"bytes":base64::engine::general_purpose::STANDARD.encode(bytes),"options":options})).unwrap())
}
fn binary(r: Response) -> Vec<u8> {
    assert!(r.ok, "{r:?}");
    base64::engine::general_purpose::STANDARD
        .decode(r.output.unwrap().binary.unwrap())
        .unwrap()
}
fn doc(r: Response) -> Document {
    Document::load_mem(&binary(r)).unwrap()
}
#[test]
fn page_content_survives_merge_extract_delete_and_reordering() {
    let sample = sample_document();
    let encoded = base64::engine::general_purpose::STANDARD.encode(&sample);
    let merged = doc(run(
        "pdf-pages",
        "merge",
        &[],
        json!({"files":[{"bytes":encoded},{"bytes":encoded}]}),
    ));
    assert_eq!(merged.get_pages().len(), 4);
    assert!(merged.extract_text(&[3]).unwrap().contains("First page"));
    for (operation, pages, expected) in [
        ("extract", "2", vec!["Second"]),
        ("delete", "1", vec!["Second"]),
        ("reorder", "2,1", vec!["Second", "First"]),
        ("reverse", "all", vec!["Second", "First"]),
    ] {
        let output = doc(run("pdf-pages", operation, &sample, json!({"pages":pages})));
        assert_eq!(output.get_pages().len(), expected.len());
        for (i, text) in expected.iter().enumerate() {
            assert!(output.extract_text(&[i as u32 + 1]).unwrap().contains(text));
        }
    }
    let rotated = doc(run(
        "pdf-pages",
        "rotate",
        &sample,
        json!({"pages":"2","angle":90}),
    ));
    let pages = rotated.get_pages();
    assert_eq!(
        rotated
            .get_dictionary(pages[&2])
            .unwrap()
            .get(b"Rotate")
            .unwrap()
            .as_i64()
            .unwrap(),
        90
    );
    assert!(!rotated.get_dictionary(pages[&1]).unwrap().has(b"Rotate"));
}
#[test]
fn pdf_rendering_has_real_pixels_and_respects_rotation() {
    let source = sample_document();
    let response = run(
        "pdf-images",
        "to-images",
        &source,
        json!({"pages":"1","dpi":72}),
    );
    let img = image::load_from_memory(&binary(response))
        .unwrap()
        .to_rgb8();
    assert_eq!(img.dimensions(), (240, 200));
    assert_eq!(img.get_pixel(30, 150).0, [255, 0, 0]);
    assert_eq!(img.get_pixel(230, 190).0, [255, 255, 255]);
    let rotated = binary(run("pdf-pages", "rotate", &source, json!({"angle":90})));
    let img = image::load_from_memory(&binary(run(
        "pdf-images",
        "to-images",
        &rotated,
        json!({"pages":"1","dpi":72}),
    )))
    .unwrap();
    assert_eq!((img.width(), img.height()), (200, 240));
    assert!(!run("pdf-images", "to-images", &source, json!({"dpi":0})).ok);
    assert!(!run("pdf-images", "to-images", &source, json!({"format":"gif"})).ok);
}
#[test]
fn metadata_unicode_clear_text_and_lossless_optimization() {
    let source = sample_document();
    let edited = binary(run(
        "pdf-metadata",
        "edit",
        &source,
        json!({"title":"中文报告 👋","author":"Kittray"}),
    ));
    let result = run("pdf-metadata", "inspect", &edited, json!({}));
    assert_eq!(result.output.unwrap().data.unwrap()["Title"], "中文报告 👋");
    let cleared = doc(run("pdf-metadata", "clear", &edited, json!({})));
    assert!(!cleared.trailer.has(b"Info"));
    assert!(!cleared.catalog().unwrap().has(b"Metadata"));
    let text = run("pdf-text", "extract", &source, json!({"pages":"2"}))
        .output
        .unwrap()
        .text;
    assert!(text.contains("Second page"));
    assert!(!text.contains("First page"));
    let optimized = binary(run("pdf-compress", "optimize", &source, json!({})));
    assert!(optimized.len() <= source.len());
    assert!(Document::load_mem(&optimized)
        .unwrap()
        .extract_text(&[1])
        .unwrap()
        .contains("First page"));
}
#[test]
fn aes256_passwords_round_trip_and_survive_edits() {
    let source = sample_document();
    let encrypted = binary(run(
        "pdf-security",
        "encrypt",
        &source,
        json!({"newPassword":"secret123"}),
    ));
    let protected = Document::load_mem(&encrypted).unwrap();
    assert!(protected.is_encrypted());
    let encrypt = protected.get_encrypted().unwrap();
    assert_eq!(encrypt.get(b"R").unwrap().as_i64().unwrap(), 6);
    assert_eq!(encrypt.get(b"Length").unwrap().as_i64().unwrap(), 256);
    assert!(
        !run(
            "pdf-text",
            "extract",
            &encrypted,
            json!({"password":"wrong"})
        )
        .ok
    );
    let edited = binary(run(
        "pdf-pages",
        "rotate",
        &encrypted,
        json!({"password":"secret123","angle":90}),
    ));
    assert!(!run("pdf-info", "inspect", &edited, json!({})).ok);
    let decrypted = doc(run(
        "pdf-security",
        "decrypt",
        &edited,
        json!({"password":"secret123"}),
    ));
    assert!(!decrypted.is_encrypted());
    assert!(decrypted.extract_text(&[1]).unwrap().contains("First page"));
    assert!(!run("pdf-security", "decrypt", &source, json!({})).ok);
}
#[test]
fn images_form_pdf_pages_and_zip_outputs_have_valid_headers() {
    let mut png = std::io::Cursor::new(Vec::new());
    image::DynamicImage::new_rgba8(32, 16)
        .write_to(&mut png, image::ImageFormat::Png)
        .unwrap();
    let result = binary(run(
        "pdf-images",
        "to-pdf",
        png.get_ref(),
        json!({"paper":"image","dpi":72,"margin":0}),
    ));
    let output = Document::load_mem(&result).unwrap();
    assert_eq!(output.get_pages().len(), 1);
    let img = image::load_from_memory(&binary(run(
        "pdf-images",
        "to-images",
        &result,
        json!({"pages":"1","dpi":72}),
    )))
    .unwrap();
    assert_eq!((img.width(), img.height()), (32, 16));
    for (tool, op) in [("pdf-pages", "split"), ("pdf-images", "to-images")] {
        let zip = binary(run(tool, op, &sample_document(), json!({})));
        assert_eq!(&zip[..4], b"PK\x03\x04");
        assert!(zip.windows(11).any(|s| s == b"report.json"));
    }
}
#[test]
fn invalid_page_selections_and_interactive_forms_fail_explicitly() {
    let source = sample_document();
    for spec in ["0", "3", "1,1", "oops", "1-"] {
        assert!(
            !run("pdf-pages", "extract", &source, json!({"pages":spec})).ok,
            "{spec}"
        );
    }
    assert!(!run("pdf-pages", "reorder", &source, json!({"pages":"1"})).ok);
    assert!(!run("pdf-pages", "delete", &source, json!({"pages":"all"})).ok);
    assert!(!run("pdf-info", "inspect", b"not a PDF", json!({})).ok);
    assert_eq!(kittray_core::pdf::pages("3-1", 3).unwrap(), vec![3, 2, 1]);
    let mut form = Document::load_mem(&source).unwrap();
    form.catalog_mut()
        .unwrap()
        .set("AcroForm", Object::Dictionary(lopdf::Dictionary::new()));
    let mut data = vec![];
    form.save_to(&mut data).unwrap();
    let result = run("pdf-pages", "extract", &data, json!({"pages":"1"}));
    assert!(!result.ok);
    assert!(result.error.unwrap().message.contains("interactive forms"));
}

#[test]
fn inherited_resources_boxes_and_rotation_survive_extraction() {
    let mut original = Document::load_mem(&sample_document()).unwrap();
    let ids = original.get_pages();
    let parent = original
        .get_dictionary(ids[&1])
        .unwrap()
        .get(b"Parent")
        .unwrap()
        .as_reference()
        .unwrap();
    let resources = original
        .get_dictionary(ids[&1])
        .unwrap()
        .get(b"Resources")
        .unwrap()
        .clone();
    let media = original
        .get_dictionary(ids[&1])
        .unwrap()
        .get(b"MediaBox")
        .unwrap()
        .clone();
    let root = original
        .get_object_mut(parent)
        .unwrap()
        .as_dict_mut()
        .unwrap();
    root.set("Resources", resources);
    root.set("MediaBox", media);
    root.set("Rotate", 90);
    for id in ids.values() {
        let page = original.get_object_mut(*id).unwrap().as_dict_mut().unwrap();
        page.remove(b"Resources");
        page.remove(b"MediaBox");
    }
    let mut data = vec![];
    original.save_to(&mut data).unwrap();
    let selected = binary(run("pdf-pages", "extract", &data, json!({"pages":"2"})));
    assert!(Document::load_mem(&selected)
        .unwrap()
        .extract_text(&[1])
        .unwrap()
        .contains("Second page"));
    let rendered = binary(run(
        "pdf-images",
        "to-images",
        &selected,
        json!({"pages":"1","dpi":72}),
    ));
    let img = image::load_from_memory(&rendered).unwrap();
    assert_eq!((img.width(), img.height()), (200, 240));
}
