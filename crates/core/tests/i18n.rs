use kittray_core::{execute, Request};
use serde_json::{json, Value};
fn run(locale: &str, tool: &str, op: &str, input: &str, options: Value) -> kittray_core::Response {
    let request: Request = serde_json::from_value(
        json!({"locale":locale,"tool":tool,"op":op,"input":input,"options":options}),
    )
    .unwrap();
    execute(request)
}
#[test]
fn errors_and_runtime_metadata_follow_the_requested_language() {
    let english = run("en", "calculator", "calculate", "1/0", json!({}));
    let chinese = run("zh-CN", "calculator", "calculate", "1/0", json!({}));
    assert!(english.error.unwrap().message.contains("Division by zero"));
    assert!(chinese.error.unwrap().message.contains("除以零"));
    let en = run("en", "http-status", "search", "资源不存在", json!({}))
        .output
        .unwrap();
    let zh = run("zh", "http-status", "search", "not found", json!({}))
        .output
        .unwrap();
    assert!(en.text.contains("Resource not found"));
    assert!(zh.text.contains("资源不存在"));
    assert_eq!(
        en.data.as_ref().unwrap()[0]["code"],
        zh.data.as_ref().unwrap()[0]["code"]
    );
    assert!(run(
        "zh",
        "cron",
        "inspect",
        "*/5 * * * *",
        json!({"timezone":"UTC"})
    )
    .output
    .unwrap()
    .text
    .contains("分钟"));
}
#[test]
fn changing_language_never_translates_user_data() {
    for locale in ["en", "zh", "unsupported"] {
        let input = r#"{"value":"成功 / Resource not found / 你好"}"#;
        let out = run(locale, "json", "format", input, json!({}))
            .output
            .unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(&out.text).unwrap()["value"],
            "成功 / Resource not found / 你好"
        );
        assert!(run(locale, "money", "convert", "10001.05", json!({}))
            .output
            .unwrap()
            .text
            .contains("壹万零壹元零伍分"));
        let yaml = run(locale, "yaml", "format", "Resource not found", json!({}))
            .output
            .unwrap();
        assert!(yaml.text.contains("Resource not found"));
    }
}
