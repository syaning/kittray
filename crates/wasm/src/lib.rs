use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn execute(request: &str) -> String {
    let response = match serde_json::from_str(request) {
        Ok(r) => kittray_core::execute(r),
        Err(e) => kittray_core::Response::failure("INVALID_INPUT", e.to_string()),
    };
    serde_json::to_string(&response).unwrap_or_else(|_| {
        "{\"ok\":false,\"error\":{\"message\":\"serialization failed\"}}".into()
    })
}
#[wasm_bindgen]
pub struct HashSession {
    state: Option<kittray_core::DigestState>,
}
#[wasm_bindgen]
impl HashSession {
    #[wasm_bindgen(constructor)]
    pub fn new(algorithm: &str) -> Result<HashSession, JsError> {
        Ok(Self {
            state: Some(
                kittray_core::DigestState::new(algorithm)
                    .map_err(|e| JsError::new(&e.to_string()))?,
            ),
        })
    }
    pub fn update(&mut self, bytes: &[u8]) -> Result<(), JsError> {
        self.state
            .as_mut()
            .ok_or_else(|| JsError::new("摘要任务已经结束"))?
            .update(bytes);
        Ok(())
    }
    pub fn finish(&mut self, format: &str, expected: &str) -> Result<String, JsError> {
        let s = self
            .state
            .take()
            .ok_or_else(|| JsError::new("摘要任务已经结束"))?;
        Ok(serde_json::to_string(&s.finish(format, expected))
            .map_err(|e| JsError::new(&e.to_string()))?)
    }
}
