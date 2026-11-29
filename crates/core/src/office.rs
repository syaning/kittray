use crate::*;
use rust_decimal::{prelude::ToPrimitive, Decimal, RoundingStrategy};
use std::str::FromStr;

fn group(mut n: u64) -> String {
    let digits = ["零", "壹", "贰", "叁", "肆", "伍", "陆", "柒", "捌", "玖"];
    let units = ["仟", "佰", "拾", ""];
    let mut out = String::new();
    let mut zero = false;
    for (i, base) in [1000, 100, 10, 1].into_iter().enumerate() {
        let k = n / base;
        n %= base;
        if k == 0 {
            if !out.is_empty() {
                zero = true
            }
        } else {
            if zero {
                out.push_str("零");
                zero = false;
            }
            out.push_str(digits[k as usize]);
            out.push_str(units[i]);
        }
    }
    out
}
fn money(r: &Request) -> Result<Output> {
    let raw = Decimal::from_str(r.input.trim())?;
    if raw.abs() > Decimal::from_str("9999999999999999.99")? {
        bail!("Amounts support up to 16 integer digits and 2 decimal places")
    };
    let rounded = raw.round_dp_with_strategy(2, RoundingStrategy::MidpointAwayFromZero);
    if raw != rounded && r.s("rounding", "exact") == "exact" {
        bail!("Amount exceeds two decimal places; explicitly choose half-up rounding")
    };
    let cent = (rounded.abs() * Decimal::from(100))
        .to_u64()
        .ok_or_else(|| anyhow::anyhow!("Amount is out of range"))?;
    let integer = cent / 100;
    let mut n = integer;
    let mut groups = vec![];
    while n > 0 {
        groups.push(n % 10000);
        n /= 10000;
    }
    let mut out = String::new();
    let names = ["", "万", "亿", "兆"];
    let mut pending = false;
    for i in (0..groups.len()).rev() {
        let g = groups[i];
        if g == 0 {
            if !out.is_empty() {
                pending = true
            }
        } else {
            if !out.is_empty() && (pending || g < 1000) {
                out.push_str("零")
            };
            out.push_str(&group(g));
            out.push_str(names[i]);
            pending = false;
        }
    }
    if out.is_empty() {
        out.push_str("零")
    };
    out.push_str("元");
    let digits = ["零", "壹", "贰", "叁", "肆", "伍", "陆", "柒", "捌", "玖"];
    let jiao = (cent % 100) / 10;
    let fen = cent % 10;
    if jiao == 0 && fen == 0 {
        out.push_str("整")
    } else {
        if jiao > 0 {
            out.push_str(digits[jiao as usize]);
            out.push_str("角")
        } else if integer > 0 && fen > 0 {
            out.push_str("零")
        };
        if fen > 0 {
            out.push_str(digits[fen as usize]);
            out.push_str("分")
        }
    }
    if rounded.is_sign_negative() && cent != 0 {
        out = format!("负{out}")
    };
    Ok(Output::json(
        json!({"amount":rounded.to_string(),"uppercase":out,"rounding":r.s("rounding","exact")}),
    ))
}
pub fn run(r: &Request) -> Result<Output> {
    match r.tool.as_str() {
        "markdown" => {
            let parser = pulldown_cmark::Parser::new_ext(
                &r.input,
                pulldown_cmark::Options::ENABLE_TABLES
                    | pulldown_cmark::Options::ENABLE_STRIKETHROUGH
                    | pulldown_cmark::Options::ENABLE_TASKLISTS
                    | pulldown_cmark::Options::ENABLE_FOOTNOTES,
            );
            let mut html = String::new();
            pulldown_cmark::html::push_html(&mut html, parser);
            let safe = ammonia::Builder::default()
                .rm_tags(&[
                    "img", "video", "audio", "iframe", "object", "embed", "style",
                ])
                .url_schemes(std::collections::HashSet::from(["https", "http", "mailto"]))
                .clean(&html)
                .to_string();
            Ok(Output {
                html: Some(safe.clone()),
                ..Output::text(safe)
            })
        }
        "table" => {
            let delimiter = match r.s("delimiter", "tab") {
                "tab" => b'\t',
                "," => b',',
                ";" => b';',
                _ => bail!("Table delimiter must be Tab, comma, or semicolon"),
            };
            let mut reader = csv::ReaderBuilder::new()
                .delimiter(delimiter)
                .has_headers(false)
                .from_reader(r.input.as_bytes());
            let mut rows = reader
                .records()
                .map(|r| {
                    r.map(|v| {
                        v.iter()
                            .map(|s| s.replace('|', "\\|").replace('\n', "<br>"))
                            .collect::<Vec<_>>()
                    })
                })
                .collect::<std::result::Result<Vec<_>, _>>()?;
            if rows.is_empty() {
                bail!("Table content is empty")
            };
            let columns = rows[0].len();
            let header = if r.b("headers", true) {
                rows.remove(0)
            } else {
                (1..=columns)
                    .map(|i| crate::i18n::message(&r.locale, &format!("Column {i}")))
                    .collect()
            };
            let alignment = match r.s("align", "left") {
                "center" => ":---:",
                "right" => "---:",
                "left" => ":---",
                _ => bail!("Unknown alignment"),
            };
            let line = |r: Vec<String>| format!("| {} |", r.join(" | "));
            let mut result = vec![line(header), line(vec![alignment.into(); columns])];
            result.extend(rows.into_iter().map(line));
            let text = result.join("\n");
            let mut html = String::new();
            pulldown_cmark::html::push_html(
                &mut html,
                pulldown_cmark::Parser::new_ext(&text, pulldown_cmark::Options::ENABLE_TABLES),
            );
            Ok(Output {
                html: Some(ammonia::clean(&html)),
                ..Output::text(text)
            })
        }
        "chinese" => {
            let s = match op(r, "spacing") {
                "halfwidth" => r
                    .input
                    .chars()
                    .map(|c| {
                        if c == '\u{3000}' {
                            ' '
                        } else if ('\u{ff01}'..='\u{ff5e}').contains(&c) {
                            char::from_u32(c as u32 - 0xfee0).unwrap()
                        } else {
                            c
                        }
                    })
                    .collect(),
                "fullwidth" => r
                    .input
                    .chars()
                    .map(|c| {
                        if c == ' ' {
                            '\u{3000}'
                        } else if ('!'..='~').contains(&c) {
                            char::from_u32(c as u32 + 0xfee0).unwrap()
                        } else {
                            c
                        }
                    })
                    .collect(),
                "spacing" => {
                    let a = regex::Regex::new(r"([\p{Han}])([A-Za-z0-9])")?
                        .replace_all(&r.input, "$1 $2")
                        .into_owned();
                    regex::Regex::new(r"([A-Za-z0-9])([\p{Han}])")?
                        .replace_all(&a, "$1 $2")
                        .into_owned()
                }
                "punctuation" => r
                    .input
                    .chars()
                    .map(|c| match c {
                        ',' => '，',
                        '.' => '。',
                        '?' => '？',
                        '!' => '！',
                        ':' => '：',
                        ';' => '；',
                        '(' => '（',
                        ')' => '）',
                        _ => c,
                    })
                    .collect(),
                _ => return Err(unsupported(r)),
            };
            Ok(Output {
                html: Some(format!(
                    "<h3>{}</h3><pre>{}</pre><h3>{}</h3><pre>{}</pre>",
                    crate::i18n::message(&r.locale, "Processed result"),
                    esc(&s),
                    crate::i18n::message(&r.locale, "Original"),
                    esc(&r.input)
                )),
                ..Output::text(s)
            })
        }
        "money" => money(r),
        _ => Err(unsupported(r)),
    }
}
