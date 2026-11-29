use crate::*;
use rand::{seq::SliceRandom, Rng};
use std::collections::HashSet;

fn generate(r: &Request, password: bool) -> Result<Output> {
    let count = r.count(1)?;
    let length = r.n("length", if password { 20 } else { 16 });
    if !(1..=4096).contains(&length) || count * length as usize > 1_000_000 {
        bail!("长度须为 1–4096，且总输出不超过一百万字符")
    }
    let mut groups: Vec<String> = vec![];
    if !r.s("charset", "").is_empty() {
        groups.push(r.s("charset", "").to_string())
    } else {
        for (key, s) in [
            ("lowercase", "abcdefghijklmnopqrstuvwxyz"),
            ("uppercase", "ABCDEFGHIJKLMNOPQRSTUVWXYZ"),
            ("digits", "0123456789"),
            ("symbols", "!@#$%^&*()-_=+[]{}:,.?"),
        ] {
            if r.b(key, if key == "symbols" { password } else { true }) {
                groups.push(s.into());
            }
        }
    }
    if r.b("excludeAmbiguous", false) {
        groups = groups
            .into_iter()
            .map(|g| g.chars().filter(|c| !"0O1Il|`'\"".contains(*c)).collect())
            .collect()
    }
    groups.retain(|g| !g.is_empty());
    if groups.is_empty() {
        bail!("请至少选择一个非空字符集")
    }
    if password && length < (groups.len() as i64) {
        bail!("长度不能小于所选字符集类别数")
    }
    let alphabet = groups
        .join("")
        .chars()
        .collect::<HashSet<_>>()
        .into_iter()
        .collect::<Vec<_>>();
    if r.b("unique", false) && (alphabet.len() as f64).powf(length as f64) < count as f64 {
        bail!("去重数量超过候选空间")
    }
    let mut rng = rand::rngs::OsRng;
    let mut out = vec![];
    let mut seen = HashSet::new();
    let mut attempts = 0;
    while out.len() < count {
        attempts += 1;
        if attempts > count * 100 + 1000 {
            bail!("去重采样空间过密，请减少数量")
        }
        let mut chars = vec![];
        if password {
            for g in &groups {
                let g: Vec<char> = g.chars().collect();
                chars.push(*g.choose(&mut rng).unwrap());
            }
        }
        while chars.len() < length as usize {
            chars.push(*alphabet.choose(&mut rng).unwrap())
        }
        chars.shuffle(&mut rng);
        let s = chars.into_iter().collect::<String>();
        if !r.b("unique", false) || seen.insert(s.clone()) {
            out.push(s)
        }
    }
    Ok(Output::text(out.join("\n")))
}
pub fn run(r: &Request) -> Result<Output> {
    match r.tool.as_str() {
        "uuid" => {
            let count = r.count(1)?;
            let mut out = vec![];
            for _ in 0..count {
                let id = match r.s("version", "v4") {
                    "v4" => uuid::Uuid::new_v4(),
                    "v7" => {
                        let date = r
                            .now
                            .as_deref()
                            .ok_or_else(|| anyhow::anyhow!("UUID v7 需要当前时间上下文"))?;
                        let d = chrono::DateTime::parse_from_rfc3339(date)?;
                        if d.timestamp() < 0 {
                            bail!("UUID v7 不支持 epoch 之前的时间")
                        };
                        uuid::Uuid::new_v7(uuid::Timestamp::from_unix(
                            uuid::NoContext,
                            d.timestamp() as u64,
                            d.timestamp_subsec_nanos(),
                        ))
                    }
                    _ => bail!("UUID 版本应为 v4 / v7"),
                };
                let mut s = if r.b("hyphens", true) {
                    id.hyphenated().to_string()
                } else {
                    id.simple().to_string()
                };
                if r.b("uppercase", false) {
                    s = s.to_uppercase()
                }
                out.push(s);
            }
            Ok(Output::text(out.join("\n")))
        }
        "password" => generate(r, true),
        "random" => {
            if op(r, "string") == "integer" {
                let count = r.count(10)?;
                let min = r.s("min", "0").parse::<i64>()?;
                let max = r.s("max", "100").parse::<i64>()?;
                if min > max {
                    bail!("最小值不能大于最大值")
                };
                if r.b("unique", false) && count as i128 > (max as i128 - min as i128 + 1) {
                    bail!("去重数量超过整数范围")
                };
                let mut rng = rand::rngs::OsRng;
                let values = if r.b("unique", false) {
                    let n = max as i128 - min as i128 + 1;
                    if n <= (count as i128 * 4) {
                        let mut all = (min..=max).collect::<Vec<_>>();
                        all.shuffle(&mut rng);
                        all.into_iter().take(count).collect::<Vec<_>>()
                    } else {
                        let mut seen = HashSet::new();
                        let mut v = vec![];
                        while v.len() < count {
                            let x = rng.gen_range(min..=max);
                            if seen.insert(x) {
                                v.push(x)
                            }
                        }
                        v
                    }
                } else {
                    (0..count).map(|_| rng.gen_range(min..=max)).collect()
                };
                Ok(Output::text(
                    values
                        .iter()
                        .map(ToString::to_string)
                        .collect::<Vec<_>>()
                        .join("\n"),
                ))
            } else if op(r, "string") == "string" {
                generate(r, false)
            } else {
                Err(unsupported(r))
            }
        }
        "placeholder" => {
            let count = r.count(3)?.min(100);
            let length = r.n("length", 120);
            if !(1..=10000).contains(&length) {
                bail!("段落长度必须为 1–10000")
            };
            let source = if r.s("language", "zh") == "en" {
                "The best tools make everyday work feel effortless. Create something useful, keep it simple, and leave room for the next idea. "
            } else {
                "好的工具让复杂的事情变得简单，让日常工作更加从容。保持专注，探索新的想法，用清晰的表达连接每一次创造。"
            };
            let text = source
                .chars()
                .cycle()
                .take(length as usize)
                .collect::<String>();
            let markdown = r.s("format", "text") == "markdown";
            Ok(Output::text(
                (0..count)
                    .map(|i| {
                        if markdown {
                            format!("## 段落 {}\n\n{}", i + 1, text)
                        } else {
                            text.clone()
                        }
                    })
                    .collect::<Vec<_>>()
                    .join("\n\n"),
            ))
        }
        _ => Err(unsupported(r)),
    }
}
