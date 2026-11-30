use kittray_core::{execute, DigestState, Request};
use serde_json::{json, Value};
fn fixture() -> String {
    let r:Request=serde_json::from_value(json!({"tool":"qr","op":"text","input":"Hello from kittray","options":{"format":"png","scale":16}})).unwrap();
    execute(r).output.unwrap().binary.unwrap()
}
#[test]
fn shared_vectors() {
    let vectors: Vec<Value> =
        serde_json::from_str(include_str!("../../../tests/vectors.json")).unwrap();
    let image = fixture();
    let mut count = 0;
    for case in vectors {
        let mut r: Request = serde_json::from_value(case["request"].clone()).unwrap();
        if [
            "qr-read",
            "image-resize",
            "image-convert",
            "image-compress",
            "image-icon",
        ]
        .contains(&r.tool.as_str())
        {
            r.bytes = Some(image.clone())
        };
        let result = execute(r);
        assert_eq!(
            result.ok,
            case["ok"].as_bool().unwrap(),
            "{}: {:?}",
            case["name"],
            result
        );
        if let Some(expected) = case.get("text") {
            assert_eq!(
                result.output.as_ref().unwrap().text,
                expected.as_str().unwrap(),
                "{}",
                case["name"]
            )
        }
        if let Some(expected) = case.get("contains") {
            assert!(
                result
                    .output
                    .as_ref()
                    .unwrap()
                    .text
                    .contains(expected.as_str().unwrap()),
                "{}: {:?}",
                case["name"],
                result
            )
        }
        count += 1;
    }
    println!("Validated {count} vectors including the complete tool catalog");
}
#[test]
fn streamed_digest_matches_full() {
    let input = vec![13u8; 3 * 1024 * 1024 + 17];
    for a in ["md5", "sha256", "sha512", "all"] {
        let mut state = DigestState::new(a).unwrap();
        for c in input.chunks(1024 * 1024) {
            state.update(c)
        }
        let o = state.finish("hex", "");
        use base64::Engine;
        let r:Request=serde_json::from_value(json!({"tool":"hash","op":if a=="all"{"all"}else{"digest"},"bytes":base64::engine::general_purpose::STANDARD.encode(&input),"options":{"algorithm":a}})).unwrap();
        assert_eq!(o.text, execute(r).output.unwrap().text)
    }
}
#[test]
fn markdown_does_not_load_external_resources() {
    let r:Request=serde_json::from_value(json!({"tool":"markdown","input":"![external](https://example.com/x.png)<script>alert(1)</script><iframe src='https://example.com'></iframe>"})).unwrap();
    let out = execute(r).output.unwrap().html.unwrap();
    assert!(!out.contains("<img"));
    assert!(!out.contains("<script"));
    assert!(!out.contains("<iframe"));
}
#[test]
fn qr_image_roundtrip() {
    let r: Request = serde_json::from_value(json!({"tool":"qr-read","bytes":fixture()})).unwrap();
    assert!(execute(r)
        .output
        .unwrap()
        .text
        .contains("Hello from kittray"));
}
#[test]
fn format_conversion_preserves_numeric_types() {
    for (from, to, input, expected) in [
        ("json", "yaml", "{\"a\":123}", "a: 123"),
        ("json", "toml", "{\"a\":123}", "a = 123"),
        ("yaml", "json", "a: 123", "\"a\": 123"),
    ] {
        let r: Request = serde_json::from_value(
            json!({"tool":"data-convert","input":input,"options":{"from":from,"to":to}}),
        )
        .unwrap();
        let response = execute(r);
        assert!(response.ok, "{:?}", response);
        let o = response.output.unwrap();
        assert!(o.text.contains(expected), "{}", o.text);
        assert!(!o.text.contains("$serde_json"));
    }
    let r: Request = serde_json::from_value(json!({"tool":"yaml","input":"a: 123"})).unwrap();
    assert!(execute(r).output.unwrap().text.contains("a: 123"));
    let r:Request=serde_json::from_value(json!({"tool":"data-convert","input":"{\"a\":0.1234567890123456789012345}","options":{"from":"json","to":"yaml"}})).unwrap();
    assert!(!execute(r).ok);
}
