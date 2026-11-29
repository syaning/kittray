use crate::*;
use base64::engine::general_purpose::{STANDARD, STANDARD_NO_PAD, URL_SAFE, URL_SAFE_NO_PAD};
use hmac::{Hmac, Mac};
use md5::Md5;
use percent_encoding::{percent_decode_str, utf8_percent_encode, NON_ALPHANUMERIC};
use sha2::{Digest, Sha256, Sha512};

fn engine(r: &Request) -> &'static base64::engine::GeneralPurpose {
    match (r.b("urlSafe", false), r.b("padding", true)) {
        (false, true) => &STANDARD,
        (false, false) => &STANDARD_NO_PAD,
        (true, true) => &URL_SAFE,
        (true, false) => &URL_SAFE_NO_PAD,
    }
}
fn display_bytes(b: Vec<u8>) -> Output {
    match String::from_utf8(b.clone()) {
        Ok(s) => Output {
            text: s,
            binary: Some(STANDARD.encode(&b)),
            media_type: Some("text/plain;charset=utf-8".into()),
            file_name: Some("decoded.txt".into()),
            ..Default::default()
        },
        Err(_) => {
            let mut o = Output::binary(&b, "application/octet-stream", "decoded.bin");
            o.text = format!(
                "Non-UTF-8 data · {} bytes\nHex: {}",
                b.len(),
                hex::encode(&b)
            );
            o
        }
    }
}
pub fn digest(data: &[u8], algorithm: &str) -> Result<Vec<u8>> {
    Ok(match algorithm {
        "md5" => Md5::digest(data).to_vec(),
        "sha256" => Sha256::digest(data).to_vec(),
        "sha512" => Sha512::digest(data).to_vec(),
        _ => bail!("Algorithm must be md5 / sha256 / sha512"),
    })
}
fn encoded(b: &[u8], r: &Request) -> String {
    match r.s("format", "hex") {
        "base64" => STANDARD.encode(b),
        "upper" => hex::encode_upper(b),
        _ => hex::encode(b),
    }
}
fn decode_secret(s: &str, fmt: &str) -> Result<Vec<u8>> {
    Ok(match fmt {
        "hex" => hex::decode(s)?,
        "base64" => STANDARD.decode(s)?,
        "text" => s.as_bytes().to_vec(),
        _ => bail!("Unknown key encoding"),
    })
}
pub fn run(r: &Request) -> Result<Output> {
    match r.tool.as_str(){
    "base64"=>match op(r,"encode"){"encode"=>Ok(Output::text(engine(r).encode(r.bytes()?))),"decode"=>{let input=if r.b("ignoreWhitespace",false){r.input.chars().filter(|c|!c.is_ascii_whitespace()).collect::<String>()}else{r.input.clone()};Ok(display_bytes(engine(r).decode(input)?))},_=>Err(unsupported(r))},
    "hex"=>match op(r,"encode"){"encode"=>{let raw=if r.b("uppercase",false){hex::encode_upper(r.bytes()?)}else{hex::encode(r.bytes()?)};let sep=r.s("separator","");let s=raw.as_bytes().chunks(2).map(|b|std::str::from_utf8(b).unwrap()).collect::<Vec<_>>().join(sep);Ok(Output::text(s))},"decode"=>{let s=r.input.replace(r.s("separator"," "),"").replace(['\n','\r','\t'],"");Ok(display_bytes(hex::decode(s)?))},_=>Err(unsupported(r))},
    "url-codec"=>{let form=r.s("mode","component")=="form";match op(r,"encode"){
        "encode"=>Ok(Output::text(if form{url::form_urlencoded::byte_serialize(r.input.as_bytes()).collect::<String>()}else{utf8_percent_encode(&r.input,NON_ALPHANUMERIC).to_string()})),
        "decode"=>{let s=if form{r.input.replace('+'," ")}else{r.input.clone()};let b=s.as_bytes();for i in 0..b.len(){if b[i]==b'%'&&(i+2>=b.len()||!b[i+1].is_ascii_hexdigit()||!b[i+2].is_ascii_hexdigit()){bail!("Invalid percent escape at byte position {i}")}}Ok(Output::text(percent_decode_str(&s).decode_utf8()?.to_string()))},_=>Err(unsupported(r))}},
    "unicode"=>match op(r,"encode"){
        "encode"=>{let mut out=String::new();for u in r.input.encode_utf16(){out.push_str(&format!("\\u{u:04x}"));}Ok(Output::text(out))},
        "decode"=>{let mut out=String::new();let mut pos=0;while pos<r.input.len(){let rest=&r.input[pos..];if rest.starts_with("\\u"){let mut units=vec![];while r.input[pos..].starts_with("\\u"){let hex=r.input.get(pos+2..pos+6).ok_or_else(||anyhow::anyhow!("Incomplete Unicode escape"))?;units.push(u16::from_str_radix(hex,16)?);pos+=6;}out.push_str(&String::from_utf16(&units)?);}else{let c=rest.chars().next().unwrap();out.push(c);pos+=c.len_utf8();}}Ok(Output::text(out))},
        "codepoints"=>Ok(Output::json(json!(r.input.chars().map(|c|json!({"character":c.to_string(),"codepoint":format!("U+{:04X}",c as u32),"utf8":hex::encode(c.to_string().as_bytes())})).collect::<Vec<_>>()))),_=>Err(unsupported(r))},
    "html-entity"=>match op(r,"encode"){"encode"=>Ok(Output::text(if r.s("style","named")=="numeric"{r.input.chars().map(|c|format!("&#{};",c as u32)).collect::<String>()}else{html_escape::encode_safe(&r.input).to_string()})),"decode"=>Ok(Output::text(html_escape::decode_html_entities(&r.input).to_string())),_=>Err(unsupported(r))},
    "hash"=>{let bytes=r.bytes()?;let algo=r.s("algorithm","sha256");if op(r,"digest")=="all"{let mut map=serde_json::Map::new();for a in ["md5","sha256","sha512"]{map.insert(a.into(),Value::String(encoded(&digest(&bytes,a)?,r)));}Ok(Output::json(Value::Object(map)))}else if op(r,"digest")=="digest"{let value=encoded(&digest(&bytes,algo)?,r);if r.s("expected","").is_empty(){Ok(Output::text(value))}else{Ok(Output::json(json!({"algorithm":algo,"digest":value,"matches":value==r.s("expected","")})))}}else{Err(unsupported(r))}},
    "hmac"=>{let key=decode_secret(r.s("key",""),r.s("keyFormat","text"))?;let data=r.bytes()?;let bytes=match r.s("algorithm","sha256"){"sha256"=>{let mut m=Hmac::<Sha256>::new_from_slice(&key)?;m.update(&data);m.finalize().into_bytes().to_vec()},"sha512"=>{let mut m=Hmac::<Sha512>::new_from_slice(&key)?;m.update(&data);m.finalize().into_bytes().to_vec()},_=>bail!("HMAC supports sha256 / sha512")};let value=encoded(&bytes,r);if r.s("expected","").is_empty(){Ok(Output::text(value))}else{Ok(Output::json(json!({"digest":value,"matches":value==r.s("expected","")})))}},
    "crc"=>{let alg=match r.s("variant","iso-hdlc"){"iso-hdlc"=>&crc::CRC_32_ISO_HDLC,"castagnoli"=>&crc::CRC_32_ISCSI,"mpeg2"=>&crc::CRC_32_MPEG_2,_=>bail!("Unknown CRC32 variant")};let crc=crc::Crc::<u32>::new(alg).checksum(&r.bytes()?);let value=format!("{crc:08x}");Ok(Output::json(json!({"variant":r.s("variant","iso-hdlc"),"hex":value,"decimal":crc.to_string(),"polynomial":format!("{:08x}",alg.poly),"initial":format!("{:08x}",alg.init),"reflectInput":alg.refin,"reflectOutput":alg.refout,"xorOutput":format!("{:08x}",alg.xorout),"matches":if r.s("expected","").is_empty(){Value::Null}else{json!(value.eq_ignore_ascii_case(r.s("expected","")))}})))},_=>Err(unsupported(r))}
}
