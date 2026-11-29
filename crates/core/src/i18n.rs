//! Localize application-owned messages only. User text and structured field IDs
//! are never recursively translated.
use regex::Regex;
use serde_json::Value;
use std::collections::HashMap;
use std::sync::OnceLock;
include!(concat!(env!("OUT_DIR"), "/i18n_catalogs.rs"));

struct Message {
    pattern: Regex,
    translated: String,
}

fn messages() -> &'static HashMap<String, Vec<Message>> {
    static MESSAGES: OnceLock<HashMap<String, Vec<Message>>> = OnceLock::new();
    MESSAGES.get_or_init(|| {
        let en: Value = serde_json::from_str(
            DICTIONARIES
                .iter()
                .find(|(locale, _)| *locale == "en")
                .unwrap()
                .1,
        )
        .unwrap();
        let placeholder = Regex::new(r"\{[^{}]*\}").unwrap();
        DICTIONARIES
            .iter()
            .filter(|(locale, _)| *locale != "en")
            .map(|(locale, source)| {
                let target: Value = serde_json::from_str(source).unwrap();
                let mut rows: Vec<_> = en
                    .as_object()
                    .unwrap()
                    .iter()
                    .filter(|(key, _)| target.get(*key).is_some())
                    .map(|(key, value)| {
                        let template = value.as_str().unwrap();
                        let mut pattern = String::from("^");
                        let mut last = 0;
                        for item in placeholder.find_iter(template) {
                            pattern.push_str(&regex::escape(&template[last..item.start()]));
                            pattern.push_str("(?s:(.*?))");
                            last = item.end();
                        }
                        pattern.push_str(&regex::escape(&template[last..]));
                        pattern.push('$');
                        (
                            template.len(),
                            Message {
                                pattern: Regex::new(&pattern).unwrap(),
                                translated: target[key].as_str().unwrap().into(),
                            },
                        )
                    })
                    .collect();
                rows.sort_by_key(|(size, _)| std::cmp::Reverse(*size));
                (
                    (*locale).into(),
                    rows.into_iter().map(|(_, message)| message).collect(),
                )
            })
            .collect()
    })
}

pub fn message(locale: &str, source: &str) -> String {
    let language = locale
        .split(['-', '_'])
        .next()
        .unwrap_or("en")
        .to_ascii_lowercase();
    if language == "en" {
        return source.into();
    }
    let Some(messages) = messages().get(&language) else {
        return source.into();
    };
    for item in messages {
        if let Some(captures) = item.pattern.captures(source) {
            let placeholder = Regex::new(r"\{[^{}]*\}").unwrap();
            let mut index = 0;
            return placeholder
                .replace_all(&item.translated, |_: &regex::Captures<'_>| {
                    index += 1;
                    captures
                        .get(index)
                        .map(|value| value.as_str())
                        .unwrap_or("")
                        .to_owned()
                })
                .into_owned();
        }
    }
    // Third-party diagnostics retain their original detail when no translation exists.
    source.into()
}

pub fn matches_message(source: &str, query: &str) -> bool {
    DICTIONARIES
        .iter()
        .any(|(locale, _)| message(locale, source).to_lowercase().contains(query))
}

pub fn output(locale: &str, tool: &str, operation: &str, mut out: crate::Output) -> crate::Output {
    if locale == "en" {
        return out;
    }
    let localize = |value: &mut Value| {
        if let Some(text) = value.as_str() {
            *value = Value::String(message(locale, text));
        }
    };
    if let Some(data) = out.data.as_mut() {
        match tool {
            "text-stats" => localize(&mut data["wordRule"]),
            "regex" => localize(&mut data["engine"]),
            "jwt" => localize(&mut data["status"]),
            "cron" => {
                localize(&mut data["note"]);
                if let Some(fields) = data["fields"].as_array_mut() {
                    for field in fields {
                        localize(&mut field["name"]);
                    }
                }
            }
            "http-status" => {
                if let Some(rows) = data.as_array_mut() {
                    for row in rows {
                        localize(&mut row["category"]);
                        localize(&mut row["description"]);
                    }
                }
            }
            _ => {}
        }
        if matches!(
            tool,
            "text-stats" | "regex" | "jwt" | "cron" | "http-status"
        ) {
            out.text = serde_json::to_string_pretty(data).unwrap_or_default();
        }
    }
    if (matches!(tool, "json" | "yaml" | "toml") && operation == "validate") || out.binary.is_some()
    {
        out.text = message(locale, &out.text);
    }
    out
}
