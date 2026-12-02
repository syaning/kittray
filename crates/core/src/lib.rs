use anyhow::{bail, Result};
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

pub mod archive;
mod convert;
mod data;
mod datetime;
mod encoding;
mod generators;
mod i18n;
mod images;
mod media;
mod network;
mod office;
pub mod pdf;
mod text;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    #[serde(default = "default_locale")]
    pub locale: String,
    pub tool: String,
    #[serde(default)]
    pub op: String,
    #[serde(default)]
    pub input: String,
    #[serde(default)]
    pub secondary: String,
    #[serde(default)]
    pub options: Value,
    #[serde(default)]
    pub bytes: Option<String>,
    #[serde(default)]
    pub now: Option<String>,
}
fn default_locale() -> String {
    "en".into()
}
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Output {
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub html: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub binary: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub media_type: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file_name: Option<String>,
}
impl Output {
    pub fn text(s: impl Into<String>) -> Self {
        Self {
            text: s.into(),
            ..Default::default()
        }
    }
    pub fn json(v: Value) -> Self {
        Self {
            text: serde_json::to_string_pretty(&v).unwrap_or_default(),
            data: Some(v),
            ..Default::default()
        }
    }
    pub fn binary(bytes: &[u8], mime: &str, name: &str) -> Self {
        Self {
            text: format!("{} · {} bytes", name, bytes.len()),
            binary: Some(base64::engine::general_purpose::STANDARD.encode(bytes)),
            media_type: Some(mime.into()),
            file_name: Some(name.into()),
            ..Default::default()
        }
    }
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolError {
    pub code: String,
    pub message: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Response {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub output: Option<Output>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<ToolError>,
    pub warnings: Vec<String>,
}
impl Response {
    pub fn failure(code: &str, message: impl Into<String>) -> Self {
        Self {
            ok: false,
            output: None,
            error: Some(ToolError {
                code: code.into(),
                message: message.into(),
            }),
            warnings: vec![],
        }
    }
}
impl Request {
    pub fn s<'a>(&'a self, k: &str, d: &'a str) -> &'a str {
        self.options.get(k).and_then(Value::as_str).unwrap_or(d)
    }
    pub fn b(&self, k: &str, d: bool) -> bool {
        self.options.get(k).and_then(Value::as_bool).unwrap_or(d)
    }
    pub fn n(&self, k: &str, d: i64) -> i64 {
        self.options
            .get(k)
            .and_then(|v| v.as_i64().or_else(|| v.as_str()?.parse().ok()))
            .unwrap_or(d)
    }
    pub fn bytes(&self) -> Result<Vec<u8>> {
        Ok(if let Some(b) = &self.bytes {
            base64::engine::general_purpose::STANDARD.decode(b)?
        } else {
            self.input.as_bytes().to_vec()
        })
    }
    pub fn count(&self, default: i64) -> Result<usize> {
        let n = self.n("count", default);
        if !(1..=10000).contains(&n) {
            bail!("Count must be 1–10000")
        }
        Ok(n as usize)
    }
}
pub fn catalog() -> Value {
    serde_json::from_str(include_str!("../../../catalog.json")).expect("valid catalog")
}
pub fn execute(r: Request) -> Response {
    if r.input.len() > 64 * 1024 * 1024
        || r.secondary.len() > 64 * 1024 * 1024
        || r.bytes.as_ref().is_some_and(|v| v.len() > 90 * 1024 * 1024)
    {
        return Response::failure(
            "LIMIT_EXCEEDED",
            i18n::message(&r.locale, "Input exceeds the 64 MiB limit"),
        );
    }
    let result = match r.tool.as_str() {
        "timestamp" | "timezone" | "datecalc" | "cron" => datetime::run(&r),
        "json" | "yaml" | "toml" | "csv" | "data-convert" => data::run(&r),
        "base64" | "url-codec" | "hex" | "unicode" | "html-entity" | "hash" | "hmac" | "crc" => {
            encoding::run(&r)
        }
        "text-stats" | "lines" | "case" | "whitespace" | "diff" | "regex" => text::run(&r),
        "uuid" | "password" | "random" | "placeholder" => generators::run(&r),
        "image-convert" | "image-compress" | "image-icon" => images::run(&r),
        "qr" | "qr-read" | "barcode" | "image-resize" => media::run(&r),
        "url" | "jwt" | "ip" | "http-status" | "mime" => network::run(&r),
        "radix" | "storage" | "units" | "color" | "calculator" => convert::run(&r),
        "markdown" | "table" | "chinese" | "money" => office::run(&r),
        "pdf-pages" | "pdf-images" | "pdf-text" | "pdf-info" | "pdf-metadata" | "pdf-compress"
        | "pdf-security" => pdf::run(&r),
        _ => Err(anyhow::anyhow!("Unknown tool: {}", r.tool)),
    };
    match result {
        Ok(o) if o.text.len() > 20 * 1024 * 1024 => Response::failure(
            "LIMIT_EXCEEDED",
            i18n::message(&r.locale, "Output exceeds the 20 MiB limit"),
        ),
        Ok(o) => Response {
            ok: true,
            error: None,
            warnings: if ["image-convert", "image-compress", "image-icon"]
                .contains(&r.tool.as_str())
            {
                images::warnings(&r, &o)
            } else if r.tool.starts_with("pdf-") {
                pdf::warnings(&r, &o)
            } else if r.tool == "jwt" {
                vec![i18n::message(
                    &r.locale,
                    "Decoded for inspection only; signature not verified",
                )]
            } else if r.tool == "hash" && r.s("algorithm", "sha256") == "md5" {
                vec![i18n::message(
                    &r.locale,
                    "MD5 is for legacy compatibility, not security verification",
                )]
            } else {
                vec![]
            },
            output: Some(i18n::output(&r.locale, &r.tool, &r.op, o)),
        },
        Err(e) => Response::failure("INVALID_INPUT", i18n::message(&r.locale, &e.to_string())),
    }
}
pub(crate) fn esc(s: &str) -> String {
    html_escape::encode_safe(s).to_string()
}
pub(crate) fn op<'a>(r: &'a Request, default: &'a str) -> &'a str {
    if r.op.is_empty() {
        default
    } else {
        &r.op
    }
}
pub(crate) fn unsupported(r: &Request) -> anyhow::Error {
    anyhow::anyhow!("Unsupported operation: {} / {}", r.tool, r.op)
}

/// Incremental digest state: adapters provide chunks without retaining the file.
pub struct DigestState {
    algorithm: String,
    md5: md5::Md5,
    sha256: sha2::Sha256,
    sha512: sha2::Sha512,
}
impl DigestState {
    pub fn new(algorithm: &str) -> Result<Self> {
        use sha2::Digest;
        if !["md5", "sha256", "sha512", "all"].contains(&algorithm) {
            bail!("Unknown digest algorithm")
        };
        Ok(Self {
            algorithm: algorithm.into(),
            md5: md5::Md5::new(),
            sha256: sha2::Sha256::new(),
            sha512: sha2::Sha512::new(),
        })
    }
    pub fn update(&mut self, bytes: &[u8]) {
        use sha2::Digest;
        match self.algorithm.as_str() {
            "md5" => self.md5.update(bytes),
            "sha256" => self.sha256.update(bytes),
            "sha512" => self.sha512.update(bytes),
            _ => {
                self.md5.update(bytes);
                self.sha256.update(bytes);
                self.sha512.update(bytes)
            }
        }
    }
    pub fn finish(self, format: &str, expected: &str) -> Output {
        use sha2::Digest;
        let encode = |b: &[u8]| match format {
            "base64" => base64::engine::general_purpose::STANDARD.encode(b),
            "upper" => hex::encode_upper(b),
            _ => hex::encode(b),
        };
        if self.algorithm == "all" {
            return Output::json(
                json!({"md5":encode(&self.md5.finalize()),"sha256":encode(&self.sha256.finalize()),"sha512":encode(&self.sha512.finalize())}),
            );
        };
        let bytes = match self.algorithm.as_str() {
            "md5" => self.md5.finalize().to_vec(),
            "sha256" => self.sha256.finalize().to_vec(),
            _ => self.sha512.finalize().to_vec(),
        };
        let value = encode(&bytes);
        if expected.is_empty() {
            Output::text(value)
        } else {
            Output::json(
                json!({"algorithm":self.algorithm,"digest":value,"matches":value==expected}),
            )
        }
    }
}
