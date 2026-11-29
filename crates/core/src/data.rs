use crate::*;
use serde::Serialize;
use std::collections::HashSet;

pub(crate) fn parse_json(s: &str) -> Result<Value> {
    let v: Value = serde_json::from_str(s)?;
    let b = s.as_bytes();
    let mut i = 0;
    let mut stack: Vec<Option<HashSet<String>>> = vec![];
    while i < b.len() {
        match b[i] {
            b'{' => {
                stack.push(Some(HashSet::new()));
                i += 1;
            }
            b'[' => {
                stack.push(None);
                i += 1;
            }
            b'}' | b']' => {
                stack.pop();
                i += 1;
            }
            b'"' => {
                let start = i;
                i += 1;
                while i < b.len() {
                    if b[i] == b'\\' {
                        i += 2;
                    } else if b[i] == b'"' {
                        i += 1;
                        break;
                    } else {
                        i += 1;
                    }
                }
                let mut j = i;
                while j < b.len() && b[j].is_ascii_whitespace() {
                    j += 1;
                }
                if j < b.len() && b[j] == b':' {
                    let key: String = serde_json::from_slice(&b[start..i])?;
                    if let Some(Some(keys)) = stack.last_mut() {
                        if !keys.insert(key.clone()) {
                            bail!("重复 JSON 键 {:?}，字节位置 {}", key, start)
                        }
                    }
                }
            }
            _ => i += 1,
        }
    }
    Ok(v)
}
fn sort(v: &mut Value) {
    match v {
        Value::Object(map) => {
            for x in map.values_mut() {
                sort(x)
            }
            map.sort_keys();
        }
        Value::Array(a) => a.iter_mut().for_each(sort),
        _ => (),
    }
}
fn tree(v: &Value) -> String {
    match v {
        Value::Object(m) => format!(
            "<details open><summary>Object · {} keys</summary><div class='tree'>{}</div></details>",
            m.len(),
            m.iter()
                .map(|(k, v)| format!("<div><b>{}</b>: {}</div>", esc(k), tree(v)))
                .collect::<String>()
        ),
        Value::Array(a) => format!(
            "<details open><summary>Array · {} items</summary><div class='tree'>{}</div></details>",
            a.len(),
            a.iter()
                .enumerate()
                .map(|(i, v)| format!("<div><b>{i}</b>: {}</div>", tree(v)))
                .collect::<String>()
        ),
        _ => format!("<code>{}</code>", esc(&v.to_string())),
    }
}
fn delimiter(r: &Request) -> Result<u8> {
    let d = r.s("delimiter", ",");
    let d = if d == "tab" || d == "\\t" { "\t" } else { d };
    if d.len() != 1 {
        bail!("分隔符必须为单个 ASCII 字符")
    }
    Ok(d.as_bytes()[0])
}
fn csv_value(r: &Request, s: &str) -> Result<Value> {
    let header = r.b("headers", true);
    let mut reader = csv::ReaderBuilder::new()
        .has_headers(header)
        .delimiter(delimiter(r)?)
        .from_reader(s.as_bytes());
    let names: Vec<String> = reader
        .headers()?
        .iter()
        .enumerate()
        .map(|(i, k)| {
            if header {
                k.to_string()
            } else {
                format!("column{}", i + 1)
            }
        })
        .collect();
    if names.iter().collect::<HashSet<_>>().len() != names.len() {
        bail!("CSV 表头存在重复列名")
    }
    let cols = r
        .s("columns", "")
        .split(',')
        .filter(|x| !x.trim().is_empty())
        .map(|x| x.trim().to_string())
        .collect::<Vec<_>>();
    if cols.iter().any(|x| !names.contains(x)) {
        bail!("选择了不存在的 CSV 列")
    }
    let mut records = vec![];
    for record in reader.records() {
        if records.len() >= 100000 {
            bail!("CSV 最多处理十万行")
        }
        let rec = record?;
        let mut map = serde_json::Map::new();
        for (i, k) in names.iter().enumerate() {
            if cols.is_empty() || cols.contains(k) {
                map.insert(k.clone(), Value::String(rec.get(i).unwrap_or("").into()));
            }
        }
        records.push(Value::Object(map));
    }
    Ok(Value::Array(records))
}
fn write_csv(v: &Value, r: &Request) -> Result<String> {
    let a = v
        .as_array()
        .ok_or_else(|| anyhow::anyhow!("CSV 转换要求 JSON 对象数组"))?;
    let mut names: Vec<String> = vec![];
    for row in a {
        for k in row
            .as_object()
            .ok_or_else(|| anyhow::anyhow!("每行必须是对象"))?
            .keys()
        {
            if !names.contains(k) {
                names.push(k.clone())
            }
        }
    }
    let selected = r
        .s("columns", "")
        .split(',')
        .filter(|x| !x.trim().is_empty())
        .map(|x| x.trim().to_string())
        .collect::<Vec<_>>();
    if !selected.is_empty() {
        if selected.iter().any(|x| !names.contains(x)) {
            bail!("选择了不存在的列")
        }
        names = selected;
    }
    let mut w = csv::WriterBuilder::new()
        .delimiter(delimiter(r)?)
        .from_writer(vec![]);
    if r.b("headers", true) {
        w.write_record(&names)?;
    }
    for row in a {
        let mut out = vec![];
        for k in &names {
            out.push(match row.get(k) {
                None | Some(Value::Null) => String::new(),
                Some(Value::String(s)) => s.clone(),
                Some(Value::Array(_) | Value::Object(_)) => {
                    bail!("CSV 不支持嵌套字段：{k}，请先展开结构")
                }
                Some(v) => v.to_string(),
            })
        }
        w.write_record(out)?;
    }
    Ok(String::from_utf8(w.into_inner()?)?)
}
pub fn run(r: &Request) -> Result<Output> {
    match r.tool.as_str() {
        "json" => {
            let mut v = parse_json(&r.input)?;
            match op(r, "format") {
                "validate" => Ok(Output::text("JSON 有效")),
                "minify" => Ok(Output::text(serde_json::to_string(&v)?)),
                "sort" => {
                    sort(&mut v);
                    Ok(Output::text(serde_json::to_string_pretty(&v)?))
                }
                "path" => {
                    let path = r.s("path", "");
                    let v = v.pointer(path).ok_or_else(|| {
                        anyhow::anyhow!("JSON Pointer 不存在；请使用 /users/0/name 形式")
                    })?;
                    Ok(Output::text(serde_json::to_string_pretty(v)?))
                }
                "tree" => {
                    if r.input.len() > 1024 * 1024 {
                        bail!("树形预览输入上限为 1 MiB，较大文件请使用格式化视图")
                    };
                    Ok(Output {
                        html: Some(tree(&v)),
                        ..Output::text(serde_json::to_string_pretty(&v)?)
                    })
                }
                "format" => {
                    let indent = match r.s("indent", "2") {
                        "2" => b"  ".as_slice(),
                        "4" => b"    ".as_slice(),
                        "tab" => b"\t".as_slice(),
                        _ => bail!("缩进应为 2、4 或 tab"),
                    };
                    let mut out = vec![];
                    let mut ser = serde_json::Serializer::with_formatter(
                        &mut out,
                        serde_json::ser::PrettyFormatter::with_indent(indent),
                    );
                    v.serialize(&mut ser)?;
                    Ok(Output::text(String::from_utf8(out)?))
                }
                _ => Err(unsupported(r)),
            }
        }
        "yaml" => {
            let docs = serde_yaml::Deserializer::from_str(&r.input)
                .map(|d| {
                    use serde::Deserialize;
                    serde_yaml::Value::deserialize(d)
                })
                .collect::<std::result::Result<Vec<_>, _>>()?;
            match op(r, "format") {
                "validate" => Ok(Output::text(format!("YAML 有效 · {} 个文档", docs.len()))),
                "inspect" => Ok(Output::json(serde_json::to_value(
                    serde_json::json!({"documents":docs}),
                )?)),
                "format" => Ok(Output::text(
                    docs.iter()
                        .map(serde_yaml::to_string)
                        .collect::<std::result::Result<Vec<_>, _>>()?
                        .join("---\n"),
                )),
                _ => Err(unsupported(r)),
            }
        }
        "toml" => {
            let v: toml::Value = toml::from_str(&r.input)?;
            match op(r, "format") {
                "format" => Ok(Output::text(toml::to_string_pretty(&v)?)),
                "validate" => Ok(Output::text("TOML 有效")),
                "inspect" => Ok(Output::json(toml_to_json(v)?)),
                _ => Err(unsupported(r)),
            }
        }
        "csv" => {
            let v = csv_value(r, &r.input)?;
            if op(r, "preview") == "export" {
                Ok(Output::text(write_csv(&v, r)?))
            } else if op(r, "preview") == "preview" {
                let rows = v.as_array().unwrap();
                let mut html = String::from("<table><thead><tr>");
                if let Some(row) = rows.first().and_then(Value::as_object) {
                    for k in row.keys() {
                        html.push_str(&format!("<th>{}</th>", esc(k)));
                    }
                }
                html.push_str("</tr></thead><tbody>");
                for row in rows.iter().take(1000) {
                    html.push_str("<tr>");
                    for v in row.as_object().unwrap().values() {
                        html.push_str(&format!("<td>{}</td>", esc(v.as_str().unwrap_or(""))));
                    }
                    html.push_str("</tr>");
                }
                html.push_str("</tbody></table>");
                Ok(Output {
                    html: Some(html),
                    ..Output::json(v)
                })
            } else {
                Err(unsupported(r))
            }
        }
        "data-convert" => {
            let from = r.s("from", "json");
            let to = r.s("to", "yaml");
            let v = match from {
                "json" => parse_json(&r.input)?,
                "yaml" => serde_yaml::from_str(&r.input)?,
                "toml" => toml_to_json(toml::from_str::<toml::Value>(&r.input)?)?,
                "csv" => csv_value(r, &r.input)?,
                _ => bail!("未知来源格式"),
            };
            let out = match to {
                "json" => serde_json::to_string_pretty(&v)?,
                "yaml" => serde_yaml::to_string(&to_yaml(&v)?)?,
                "toml" => toml::to_string_pretty(&to_toml(&v)?)?,
                "csv" => write_csv(&v, r)?,
                _ => bail!("未知目标格式"),
            };
            Ok(Output::text(out))
        }
        _ => Err(unsupported(r)),
    }
}

// Arbitrary-precision serde_json numbers use a private Serde struct. Convert
// explicitly before using a different serializer; never leak that struct.
fn exact_float(n: &serde_json::Number) -> Result<f64> {
    let f = n
        .as_f64()
        .filter(|n| n.is_finite())
        .ok_or_else(|| anyhow::anyhow!("目标格式不支持该数值范围"))?;
    let raw = n.to_string();
    let normalized = f.to_string();
    let decimal = |s: &str| {
        rust_decimal::Decimal::from_str_exact(s)
            .or_else(|_| rust_decimal::Decimal::from_scientific(s))
    };
    if raw != normalized && !matches!((decimal(&raw),decimal(&normalized)),(Ok(a),Ok(b)) if a==b) {
        bail!("目标格式的浮点数无法无损表达 {raw}；请保留 JSON 或显式将该字段转换为字符串")
    }
    Ok(f)
}
fn to_yaml(v: &Value) -> Result<serde_yaml::Value> {
    use serde_yaml::{Number, Value as Y};
    Ok(match v {
        Value::Null => Y::Null,
        Value::Bool(b) => Y::Bool(*b),
        Value::String(s) => Y::String(s.clone()),
        Value::Number(n) => Y::Number(if let Some(i) = n.as_i64() {
            Number::from(i)
        } else if let Some(u) = n.as_u64() {
            Number::from(u)
        } else {
            Number::from(exact_float(n)?)
        }),
        Value::Array(a) => Y::Sequence(a.iter().map(to_yaml).collect::<Result<Vec<_>>>()?),
        Value::Object(m) => {
            let mut map = serde_yaml::Mapping::new();
            for (k, v) in m {
                map.insert(Y::String(k.clone()), to_yaml(v)?);
            }
            Y::Mapping(map)
        }
    })
}
fn to_toml(v: &Value) -> Result<toml::Value> {
    use toml::Value as T;
    Ok(match v {
        Value::Null => bail!("TOML 没有 null 类型；请先移除空值或转换为字符串"),
        Value::Bool(b) => T::Boolean(*b),
        Value::String(s) => T::String(s.clone()),
        Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                T::Integer(i)
            } else if n.as_u64().is_some() {
                bail!("TOML 整数范围为有符号 64 位")
            } else {
                T::Float(exact_float(n)?)
            }
        }
        Value::Array(a) => T::Array(a.iter().map(to_toml).collect::<Result<Vec<_>>>()?),
        Value::Object(m) => {
            let mut map = toml::map::Map::new();
            for (k, v) in m {
                map.insert(k.clone(), to_toml(v)?);
            }
            T::Table(map)
        }
    })
}

fn toml_to_json(v: toml::Value) -> Result<Value> {
    Ok(match v {
        toml::Value::String(s) => Value::String(s),
        toml::Value::Datetime(d) => Value::String(d.to_string()),
        toml::Value::Integer(i) => json!(i),
        toml::Value::Float(f) => {
            if f.is_finite() {
                json!(f)
            } else {
                bail!("JSON 不支持 TOML 的 nan / inf 数值")
            }
        }
        toml::Value::Boolean(b) => Value::Bool(b),
        toml::Value::Array(a) => Value::Array(
            a.into_iter()
                .map(toml_to_json)
                .collect::<Result<Vec<_>>>()?,
        ),
        toml::Value::Table(m) => {
            let mut map = serde_json::Map::new();
            for (k, v) in m {
                map.insert(k, toml_to_json(v)?);
            }
            Value::Object(map)
        }
    })
}
