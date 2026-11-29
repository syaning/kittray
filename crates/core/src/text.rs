use crate::*;
use convert_case::{Case, Casing};
use std::collections::HashSet;
use unicode_segmentation::UnicodeSegmentation;

pub fn run(r: &Request) -> Result<Output> {
    if r.input.lines().take(100001).count() > 100000 {
        bail!("Text tools support at most 100000 lines")
    }
    match r.tool.as_str() {
        "text-stats" => Ok(Output::json(
            json!({"bytes":r.input.len(),"codepoints":r.input.chars().count(),"graphemes":r.input.graphemes(true).count(),"words":r.input.unicode_words().count(),"wordRule":"Unicode UAX #29 word boundaries; Chinese uses boundary counts, not linguistic segmentation","lines":if r.input.is_empty(){0}else{r.input.lines().count()},"nonWhitespace":r.input.chars().filter(|c|!c.is_whitespace()).count()}),
        )),
        "lines" => {
            let mut lines = r.input.lines().map(str::to_string).collect::<Vec<_>>();
            let operation = op(r, "dedup");
            match operation {
                "dedup" => {
                    let mut seen = HashSet::new();
                    lines.retain(|s| {
                        seen.insert(if r.b("ignoreCase", false) {
                            s.to_lowercase()
                        } else {
                            s.clone()
                        })
                    });
                }
                "sort" => {
                    if r.b("ignoreCase", false) {
                        lines.sort_by_key(|s| s.to_lowercase())
                    } else {
                        lines.sort()
                    }
                    if r.b("descending", false) {
                        lines.reverse()
                    }
                }
                "remove-empty" => lines.retain(|s| !s.trim().is_empty()),
                "filter" => {
                    let re = regex::Regex::new(r.s("pattern", ""))?;
                    lines.retain(|s| re.is_match(s) != r.b("invert", false));
                }
                "number" => {
                    lines = lines
                        .iter()
                        .enumerate()
                        .map(|(i, s)| format!("{}{}{}", i + 1, r.s("separator", ". "), s))
                        .collect()
                }
                "affix" => {
                    lines = lines
                        .iter()
                        .map(|s| format!("{}{}{}", r.s("prefix", ""), s, r.s("suffix", "")))
                        .collect()
                }
                "join" => return Ok(Output::text(lines.join(r.s("separator", ", ")))),
                "split" => {
                    let separator = r.s("separator", ",");
                    if separator.is_empty() {
                        bail!("Delimiter cannot be empty")
                    }
                    return Ok(Output::text(
                        r.input.split(separator).collect::<Vec<_>>().join("\n"),
                    ));
                }
                _ => return Err(unsupported(r)),
            };
            Ok(Output::text(lines.join("\n")))
        }
        "case" => {
            let s = match op(r, "camel") {
                "upper" => r.input.to_uppercase(),
                "lower" => r.input.to_lowercase(),
                "camel" => r.input.to_case(Case::Camel),
                "pascal" => r.input.to_case(Case::Pascal),
                "snake" => r.input.to_case(Case::Snake),
                "kebab" => r.input.to_case(Case::Kebab),
                "title" => r.input.to_case(Case::Title),
                _ => return Err(unsupported(r)),
            };
            Ok(Output::text(s))
        }
        "whitespace" => {
            let width = r.n("width", 4);
            if !(1..=16).contains(&width) {
                bail!("Tab width must be 1–16")
            };
            let s = match op(r, "trim") {
                "trim" => r
                    .input
                    .lines()
                    .map(str::trim)
                    .collect::<Vec<_>>()
                    .join("\n"),
                "collapse" => regex::Regex::new(r"[\t ]+")?
                    .replace_all(&r.input, " ")
                    .into_owned(),
                "tabs-to-spaces" => r.input.replace('\t', &" ".repeat(width as usize)),
                "spaces-to-tabs" => r.input.replace(&" ".repeat(width as usize), "\t"),
                "lf" => r.input.replace("\r\n", "\n").replace('\r', "\n"),
                "crlf" => r
                    .input
                    .replace("\r\n", "\n")
                    .replace('\r', "\n")
                    .replace('\n', "\r\n"),
                "bom" => {
                    return Ok(Output::json(
                        json!({"hasUtf8Bom":r.input.starts_with('\u{feff}'),"textWithoutBom":r.input.trim_start_matches('\u{feff}')}),
                    ))
                }
                _ => return Err(unsupported(r)),
            };
            Ok(Output::text(s))
        }
        "diff" => {
            if r.input.len() + r.secondary.len() > 256 * 1024
                || r.input.lines().chain(r.secondary.lines()).count() > 4000
                || r.input
                    .lines()
                    .chain(r.secondary.lines())
                    .any(|s| s.len() > 4096)
            {
                bail!("Text diff is limited to 256 KiB, 4000 lines, and 4096 bytes per line; format long JSON first")
            }
            let a = if r.b("ignoreWhitespace", false) {
                r.input
                    .lines()
                    .map(str::trim)
                    .collect::<Vec<_>>()
                    .join("\n")
            } else {
                r.input.clone()
            };
            let b = if r.b("ignoreWhitespace", false) {
                r.secondary
                    .lines()
                    .map(str::trim)
                    .collect::<Vec<_>>()
                    .join("\n")
            } else {
                r.secondary.clone()
            };
            let diff = similar::TextDiff::configure()
                .algorithm(similar::Algorithm::Patience)
                .diff_lines(&a, &b);
            let unified = diff
                .unified_diff()
                .header(
                    &crate::i18n::message(&r.locale, "Input A"),
                    &crate::i18n::message(&r.locale, "Input B"),
                )
                .to_string();
            let mut html = String::from("<div class='diff'>");
            for op in diff.ops() {
                for change in diff.iter_inline_changes(op) {
                    let class = match change.tag() {
                        similar::ChangeTag::Delete => "del",
                        similar::ChangeTag::Insert => "ins",
                        _ => "equal",
                    };
                    html.push_str(&format!("<div class='{class}'><span class='ln'>{}</span><span class='ln'>{}</span><code>",change.old_index().map(|n|(n+1).to_string()).unwrap_or_default(),change.new_index().map(|n|(n+1).to_string()).unwrap_or_default()));
                    for (emphasized, value) in change.iter_strings_lossy() {
                        if emphasized {
                            html.push_str(&format!("<mark>{}</mark>", esc(&value)))
                        } else {
                            html.push_str(&esc(&value))
                        }
                    }
                    html.push_str("</code></div>");
                }
            }
            html.push_str("</div>");
            Ok(Output {
                html: Some(html),
                ..Output::text(if unified.is_empty() {
                    crate::i18n::message(&r.locale, "Contents are identical")
                } else {
                    unified
                })
            })
        }
        "regex" => {
            let pattern = r.s("pattern", r"\w+");
            if pattern.len() > 8192 || r.input.len() > 5 * 1024 * 1024 {
                bail!("Regex patterns are limited to 8 KiB and input to 5 MiB")
            }
            let re = regex::RegexBuilder::new(pattern)
                .case_insensitive(r.b("ignoreCase", false))
                .multi_line(r.b("multiline", false))
                .dot_matches_new_line(r.b("dotAll", false))
                .size_limit(2 * 1024 * 1024)
                .build()?;
            if re.captures_len() > 101 {
                bail!("At most 100 capture groups are supported")
            }
            match op(r, "match") {
                "match" => {
                    let mut matches = Vec::new();
                    let mut size = 0usize;
                    for caps in re.captures_iter(&r.input).take(10000) {
                        size += caps.iter().flatten().map(|m| m.len()).sum::<usize>();
                        if size > 10 * 1024 * 1024 {
                            bail!("Regex capture output exceeds 10 MiB")
                        }
                        let m = caps.get(0).unwrap();
                        matches.push(json!({"match":m.as_str(),"byteStart":m.start(),"byteEnd":m.end(),"groups":caps.iter().skip(1).map(|c|c.map(|m|m.as_str())).collect::<Vec<_>>() }));
                    }
                    Ok(Output::json(
                        json!({"engine":"Rust regex (no backreferences or lookaround)","count":matches.len(),"matches":matches}),
                    ))
                }
                "replace" => Ok(Output::text(if r.b("global", true) {
                    re.replace_all(&r.input, r.s("replacement", ""))
                        .into_owned()
                } else {
                    re.replace(&r.input, r.s("replacement", "")).into_owned()
                })),
                _ => Err(unsupported(r)),
            }
        }
        _ => Err(unsupported(r)),
    }
}
