use crate::*;
use base64::engine::general_purpose::{URL_SAFE, URL_SAFE_NO_PAD};
use ipnet::IpNet;
use std::net::IpAddr;
use url::Url;

pub fn run(r: &Request) -> Result<Output> {
    match r.tool.as_str() {
        "url" => {
            let mut u = Url::parse(r.input.trim())?;
            match op(r, "parse") {
                "parse" => Ok(Output::json(
                    json!({"url":u.as_str(),"scheme":u.scheme(),"host":u.host_str(),"port":u.port(),"effectivePort":u.port_or_known_default(),"username":u.username(),"password":u.password(),"path":u.path(),"query":u.query(),"parameters":u.query_pairs().map(|(k,v)|json!([k,v])).collect::<Vec<_>>(),"fragment":u.fragment()}),
                )),
                "query" => {
                    let v: Value = serde_json::from_str(&r.secondary)?;
                    let pairs = v.as_array().ok_or_else(|| {
                        anyhow::anyhow!("Enter parameters as a [[\"key\",\"value\"]] array to preserve duplicate keys")
                    })?;
                    u.set_query(None);
                    {
                        let mut q = u.query_pairs_mut();
                        for p in pairs {
                            let a = p.as_array().filter(|a| a.len() == 2).ok_or_else(|| {
                                anyhow::anyhow!("Each item must contain a key and a value")
                            })?;
                            q.append_pair(
                                a[0].as_str()
                                    .ok_or_else(|| anyhow::anyhow!("Keys must be strings"))?,
                                a[1].as_str()
                                    .ok_or_else(|| anyhow::anyhow!("Values must be strings"))?,
                            );
                        }
                    }
                    Ok(Output::text(u.to_string()))
                }
                "build" => {
                    if !r.s("scheme", "").is_empty() {
                        u.set_scheme(r.s("scheme", ""))
                            .map_err(|_| anyhow::anyhow!("Invalid scheme"))?;
                    }
                    if !r.s("host", "").is_empty() {
                        u.set_host(Some(r.s("host", "")))?;
                    }
                    if !r.s("path", "").is_empty() {
                        u.set_path(r.s("path", ""));
                    }
                    if !r.s("fragment", "").is_empty() {
                        u.set_fragment(Some(r.s("fragment", "")));
                    }
                    if !r.s("port", "").is_empty() {
                        u.set_port(Some(r.s("port", "").parse()?))
                            .map_err(|_| anyhow::anyhow!("Invalid port"))?;
                    }
                    Ok(Output::text(u.to_string()))
                }
                _ => Err(unsupported(r)),
            }
        }
        "jwt" => {
            let parts = r.input.trim().split('.').collect::<Vec<_>>();
            if parts.len() != 3 {
                bail!("JWT must contain three Base64URL segments")
            };
            let decode = |s: &str| -> Result<Value> {
                let bytes = URL_SAFE_NO_PAD.decode(s).or_else(|_| URL_SAFE.decode(s))?;
                Ok(serde_json::from_slice(&bytes)?)
            };
            let header = decode(parts[0])?;
            let payload = decode(parts[1])?;
            let mut times = serde_json::Map::new();
            for k in ["iat", "exp", "nbf"] {
                if let Some(n) = payload.get(k).and_then(Value::as_i64) {
                    if let Some(d) = chrono::DateTime::from_timestamp(n, 0) {
                        times.insert(
                            k.into(),
                            json!({"unixSeconds":n.to_string(),"utc":d.to_rfc3339()}),
                        );
                    }
                }
            }
            Ok(Output::json(
                json!({"signatureVerified":false,"status":"Signature not verified; content inspection only","header":header,"payload":payload,"times":times}),
            ))
        }
        "ip" => {
            let s = r.input.trim();
            if s.contains('/') {
                let net: IpNet = s.parse()?;
                let count = match net {
                    IpNet::V4(n) => (1u128 << (32 - n.prefix_len())).to_string(),
                    IpNet::V6(n) => {
                        if n.prefix_len() == 0 {
                            "340282366920938463463374607431768211456".into()
                        } else {
                            (1u128 << (128 - n.prefix_len())).to_string()
                        }
                    }
                };
                Ok(Output::json(
                    json!({"version":if matches!(net,IpNet::V4(_)){"IPv4"}else{"IPv6"},"input":net.to_string(),"network":net.network().to_string(),"lastAddress":net.broadcast().to_string(),"netmask":net.netmask().to_string(),"prefixLength":net.prefix_len(),"addressCount":count}),
                ))
            } else {
                let ip: IpAddr = s.parse()?;
                let (integer, hex) = match ip {
                    IpAddr::V4(v) => (u32::from(v).to_string(), format!("{:08x}", u32::from(v))),
                    IpAddr::V6(v) => (u128::from(v).to_string(), format!("{:032x}", u128::from(v))),
                };
                Ok(Output::json(
                    json!({"address":ip.to_string(),"version":if ip.is_ipv4(){"IPv4"}else{"IPv6"},"integer":integer,"hex":hex,"loopback":ip.is_loopback(),"unspecified":ip.is_unspecified(),"multicast":ip.is_multicast()}),
                ))
            }
        }
        "http-status" => {
            let q = r.input.trim().to_lowercase();
            let mut rows = vec![];
            for n in 100..=599 {
                let status = http::StatusCode::from_u16(n)?;
                if let Some(reason) = status.canonical_reason() {
                    {
                        rows.push(json!({"code":n,"reason":reason,"category":match n/100{1=>"Informational",2=>"Success",3=>"Redirection",4=>"Client error",_=>"Server error"},"description":match n{200=>"Request succeeded",201=>"Resource created",204=>"Success with no response content",301=>"Permanent redirect",302=>"Temporary redirect",304=>"Cached content may be used",400=>"Invalid request syntax or parameters",401=>"Authentication required",403=>"Access denied",404=>"Resource not found",409=>"Resource state conflict",422=>"Content cannot be processed",429=>"Too many requests",500=>"Internal server error",502=>"Invalid response from upstream",503=>"Service temporarily unavailable",504=>"Upstream response timed out",_=>reason}}))
                    }
                }
            }
            rows.retain(|row| {
                q.is_empty()
                    || row.to_string().to_lowercase().contains(&q)
                    || ["category", "description"].iter().any(|key| {
                        row[*key]
                            .as_str()
                            .is_some_and(|value| crate::i18n::matches_message(value, &q))
                    })
            });
            Ok(Output::json(json!(rows)))
        }
        "mime" => {
            let s = r.input.trim();
            if s.contains('/') {
                Ok(Output::json(
                    json!({"mime":s,"extensions":mime_guess::get_mime_extensions_str(s).unwrap_or(&[])}),
                ))
            } else {
                let ext = s.rsplit('.').next().unwrap_or(s);
                let values = mime_guess::from_ext(ext)
                    .iter()
                    .map(|m| m.to_string())
                    .collect::<Vec<_>>();
                Ok(Output::json(json!({"extension":ext,"types":values})))
            }
        }
        _ => Err(unsupported(r)),
    }
}
