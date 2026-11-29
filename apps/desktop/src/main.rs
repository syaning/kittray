#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[tauri::command]
async fn execute(request: kittray_core::Request) -> kittray_core::Response {
    tauri::async_runtime::spawn_blocking(move || kittray_core::execute(request))
        .await
        .unwrap_or_else(|e| kittray_core::Response::failure("INTERNAL_ERROR", e.to_string()))
}

#[tauri::command]
async fn copy_text(text: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        arboard::Clipboard::new()
            .and_then(|mut c| c.set_text(text))
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn save_output(name: String, text: String, binary: Option<String>) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        use base64::Engine;
        let name = std::path::Path::new(&name)
            .file_name()
            .and_then(|x| x.to_str())
            .unwrap_or("result.txt")
            .to_string();
        let Some(path) = rfd::FileDialog::new().set_file_name(name).save_file() else {
            return Ok(false);
        };
        let bytes = if let Some(binary) = binary {
            base64::engine::general_purpose::STANDARD
                .decode(binary)
                .map_err(|e| e.to_string())?
        } else {
            text.into_bytes()
        };
        std::fs::write(path, bytes).map_err(|e| e.to_string())?;
        Ok(true)
    })
    .await
    .map_err(|e| e.to_string())?
}
fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![execute, copy_text, save_output])
        .run(tauri::generate_context!())
        .expect("failed to launch kittray");
}
