use base64::Engine;
use kittray_core::{execute, pdf::sample_document, Request};
use serde_json::json;
fn main() {
    let normal = base64::engine::general_purpose::STANDARD.encode(sample_document());
    let r:Request=serde_json::from_value(json!({"tool":"pdf-security","op":"encrypt","bytes":normal,"options":{"newPassword":"kittray-demo"}})).unwrap();
    let result = execute(r);
    assert!(result.ok, "{result:?}");
    println!("{}",serde_json::to_string_pretty(&json!({"document":normal,"encrypted":result.output.unwrap().binary.unwrap(),"password":"kittray-demo"})).unwrap());
}
