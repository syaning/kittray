use base64::Engine;
use clap::Parser;
use kittray_core::{Output, Request, Response};
use serde_json::{json, Value};
use std::{
    fs::{self, OpenOptions},
    io::{self, IsTerminal, Read, Write},
    path::PathBuf,
};
mod image_batch;
mod pdf;

#[derive(Parser, Debug)]
#[command(
    name = "kittray",
    version,
    about = "kittray · Local developer and office tools",
    long_about = "kittray · A local-first Rust toolbox\n\nExamples:\n  kittray list\n  kittray json format --text '{\"a\":1}'\n  kittray hash sha256 --input archive.zip\n  kittray timestamp from-unix --text 0 --unit ms\n  kittray qr text --text hello --set format=png --output qr.png\n  kittray describe regex\n\nUse --set key=value to configure a tool. Run kittray describe <tool> for operations, defaults, and examples."
)]
struct Args {
    /// Tool ID, or list / describe. Defaults to list.
    tool: Option<String>,
    /// Operation ID, or the tool ID when using describe.
    operation: Option<String>,
    /// Read primary input from this literal text.
    #[arg(long, conflicts_with = "input", allow_hyphen_values = true)]
    text: Option<String>,
    /// Read input from a file; repeat for image batches or PDF merging, or use - for stdin.
    #[arg(short, long)]
    input: Vec<PathBuf>,
    /// Export an image batch as ZIP, including a per-file report.
    #[arg(long)]
    batch: bool,
    /// Read the current PDF password from a UTF-8 file (one trailing newline is removed).
    #[arg(long)]
    password_file: Option<PathBuf>,
    /// Read a new PDF opening password from a UTF-8 file.
    #[arg(long)]
    new_password_file: Option<PathBuf>,
    /// Provide a second literal text input.
    #[arg(long)]
    secondary: Option<String>,
    /// Read the second input from a UTF-8 file.
    #[arg(long)]
    secondary_file: Option<PathBuf>,
    /// Write the result to a file instead of stdout.
    #[arg(short, long)]
    output: Option<PathBuf>,
    /// Allow overwriting an existing output file.
    #[arg(long)]
    force: bool,
    /// Print the raw result or a structured JSON response.
    #[arg(long,default_value="raw",value_parser=["raw","json"])]
    output_mode: String,
    /// Supply tool options as a JSON object.
    #[arg(long, default_value = "{}")]
    options: String,
    /// Set a tool option; may be repeated. Values may be JSON literals.
    #[arg(long = "set", value_name = "KEY=VALUE")]
    settings: Vec<String>,
    /// Timestamp unit: s, ms, us, or ns.
    #[arg(long)]
    unit: Option<String>,
    /// Target IANA time zone for date and time tools.
    #[arg(long)]
    to_tz: Option<String>,
    /// Digest algorithm for the selected tool.
    #[arg(long)]
    algorithm: Option<String>,
    /// Output format supported by the selected tool.
    #[arg(long)]
    format: Option<String>,
    /// JSON indentation: 2, 4, or tab.
    #[arg(long)]
    indent: Option<String>,
    /// Override the current instant with an RFC 3339 timestamp.
    #[arg(long)]
    now: Option<String>,
}
fn main() {
    let args = Args::parse();
    let result = run(&args);
    if let Err((code, e)) = result {
        if e.is_empty() {
            std::process::exit(code);
        }
        if code == 0 {
            std::process::exit(0)
        };
        if args.output_mode == "json" {
            println!(
                "{}",
                serde_json::to_string(&Response::failure(
                    if code == 3 {
                        "IO_ERROR"
                    } else {
                        "INVALID_INPUT"
                    },
                    e
                ))
                .unwrap()
            );
        } else {
            eprintln!("Error: {e}")
        };
        std::process::exit(code)
    }
}
fn run(a: &Args) -> Result<(), (i32, String)> {
    let fail = |e: &dyn std::fmt::Display| (2, e.to_string());
    let ioerr = |e: io::Error| {
        if e.kind() == io::ErrorKind::BrokenPipe {
            (0, String::new())
        } else {
            (3, e.to_string())
        }
    };
    let cat = kittray_core::catalog();
    let tool = a.tool.as_deref().unwrap_or("list");
    if tool == "list" {
        if a.output_mode == "json" {
            println!("{cat}")
        } else {
            for category in cat["categories"].as_array().unwrap() {
                println!("\n{}", category["name"].as_str().unwrap());
                for t in cat["tools"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .filter(|t| t["category"] == category["id"])
                {
                    println!(
                        "  {:16} {}",
                        t["id"].as_str().unwrap(),
                        t["name"].as_str().unwrap()
                    );
                }
            }
        }
        return Ok(());
    }
    if tool == "describe" {
        let id = a.operation.as_deref().ok_or((
            2,
            "Specify a tool ID, for example: kittray describe json".into(),
        ))?;
        let t = cat["tools"]
            .as_array()
            .unwrap()
            .iter()
            .find(|t| t["id"] == id)
            .ok_or((2, format!("Unknown tool: {id}")))?;
        println!("{}", serde_json::to_string_pretty(t).unwrap());
        return Ok(());
    }
    let tool = if tool == "date" { "timestamp" } else { tool };
    let mut operation = a.operation.clone().unwrap_or_default();
    let entry = cat["tools"]
        .as_array()
        .unwrap()
        .iter()
        .find(|t| t["id"] == tool)
        .ok_or((
            2,
            format!("Unknown tool: {tool}. Run kittray list to see available tools."),
        ))?;
    let mut options = serde_json::Map::new();
    for field in entry["options"].as_array().unwrap() {
        options.insert(
            field["id"].as_str().unwrap().into(),
            field["default"].clone(),
        );
    }
    let provided: Value = serde_json::from_str(&a.options).map_err(|e| fail(&e))?;
    for (k, v) in provided
        .as_object()
        .ok_or((2, "--options must be a JSON object".into()))?
    {
        options.insert(k.clone(), v.clone());
    }
    for setting in &a.settings {
        let (k, v) = setting
            .split_once('=')
            .ok_or((2, "--set requires key=value".into()))?;
        options.insert(
            k.into(),
            serde_json::from_str(v).unwrap_or_else(|_| json!(v)),
        );
    }
    for (k, v) in [
        ("unit", &a.unit),
        ("timezone", &a.to_tz),
        ("algorithm", &a.algorithm),
        ("format", &a.format),
        ("indent", &a.indent),
    ] {
        if let Some(v) = v {
            options.insert(k.into(), json!(v));
        }
    }
    if tool == "hash" && ["md5", "sha256", "sha512"].contains(&operation.as_str()) {
        options.insert("algorithm".into(), json!(operation));
        operation = "digest".into()
    }
    if operation.is_empty() {
        operation = entry["operations"][0]["id"].as_str().unwrap().into()
    }
    if !entry["operations"]
        .as_array()
        .unwrap()
        .iter()
        .any(|o| o["id"] == operation)
    {
        return Err((
            2,
            format!("Unknown operation: {operation}. Run kittray describe {tool} for usage."),
        ));
    }
    if tool.starts_with("pdf-") {
        return pdf::run(a, tool, &operation, Value::Object(options));
    }
    if a.password_file.is_some() || a.new_password_file.is_some() {
        return Err((2, "Password files are supported only by PDF tools".into()));
    }
    if a.batch || a.input.len() > 1 {
        return image_batch::run(a, tool, &operation, Value::Object(options));
    }
    if a.text.is_none()
        && (!a.input.is_empty() || !io::stdin().is_terminal())
        && tool == "hash"
        && a.output_mode == "raw"
    {
        let mut reader = input_reader(a).map_err(ioerr)?;
        let algorithm = if operation == "all" {
            "all"
        } else {
            options["algorithm"].as_str().unwrap_or("sha256")
        };
        let mut state = kittray_core::DigestState::new(algorithm).map_err(|e| fail(&e))?;
        let mut buffer = vec![0u8; 1024 * 1024];
        loop {
            let n = reader.read(&mut buffer).map_err(ioerr)?;
            if n == 0 {
                break;
            };
            state.update(&buffer[..n])
        }
        let o = state.finish(
            options["format"].as_str().unwrap_or("hex"),
            options
                .get("expected")
                .and_then(Value::as_str)
                .unwrap_or(""),
        );
        return write_output(a, o, false).map_err(ioerr);
    }
    if a.text.is_none()
        && (!a.input.is_empty() || !io::stdin().is_terminal())
        && (operation == "encode" || a.output.is_some() || !io::stdout().is_terminal())
        && tool == "base64"
        && a.output_mode == "raw"
        && !options
            .get("ignoreWhitespace")
            .and_then(Value::as_bool)
            .unwrap_or(false)
    {
        let mut reader = input_reader(a).map_err(ioerr)?;
        let mut writer = output_writer(a, operation == "decode").map_err(ioerr)?;
        let url = options
            .get("urlSafe")
            .and_then(Value::as_bool)
            .unwrap_or(false);
        let padding = options
            .get("padding")
            .and_then(Value::as_bool)
            .unwrap_or(true);
        use base64::engine::general_purpose::*;
        let engine = match (url, padding) {
            (false, true) => STANDARD,
            (false, false) => STANDARD_NO_PAD,
            (true, true) => URL_SAFE,
            (true, false) => URL_SAFE_NO_PAD,
        };
        if operation == "encode" {
            let mut enc = base64::write::EncoderWriter::new(&mut writer, &engine);
            io::copy(&mut reader, &mut enc).map_err(ioerr)?;
            enc.finish().map_err(ioerr)?;
        } else {
            let mut dec = base64::read::DecoderReader::new(reader, &engine);
            io::copy(&mut dec, &mut writer).map_err(|e| fail(&e))?;
        }
        return Ok(());
    }
    let bytes = if let Some(t) = &a.text {
        t.as_bytes().to_vec()
    } else if !a.input.is_empty() || !io::stdin().is_terminal() {
        let mut v = vec![];
        input_reader(a)
            .map_err(ioerr)?
            .take(64 * 1024 * 1024 + 1)
            .read_to_end(&mut v)
            .map_err(ioerr)?;
        if v.len() > 64 * 1024 * 1024 {
            return Err((2, "Input exceeds the 64 MiB limit".into()));
        };
        v
    } else if entry["inputKind"] == "none" {
        vec![]
    } else {
        return Err((
            2,
            "Provide input with --text, --input, or a pipe. See kittray describe <tool> for examples.".into(),
        ));
    };
    let binary =
        entry["inputKind"] == "image" || (entry["inputKind"] == "bytes" && operation != "decode");
    let input = if binary {
        String::new()
    } else {
        String::from_utf8(bytes.clone()).map_err(|e| fail(&e))?
    };
    let now = a.now.clone().unwrap_or_else(|| {
        let n = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default();
        format!(
            "{}Z",
            chrono::DateTime::from_timestamp(n.as_secs() as i64, n.subsec_nanos())
                .unwrap()
                .format("%Y-%m-%dT%H:%M:%S%.f")
        )
    });
    let secondary = if let Some(path) = &a.secondary_file {
        fs::read_to_string(path).map_err(ioerr)?
    } else {
        a.secondary.clone().unwrap_or_default()
    };
    let response = kittray_core::execute(Request {
        locale: "en".into(),
        tool: tool.into(),
        op: operation.clone(),
        input,
        secondary,
        options: Value::Object(options),
        bytes: if binary {
            Some(base64::engine::general_purpose::STANDARD.encode(bytes))
        } else {
            None
        },
        now: Some(now),
    });
    if !response.ok {
        let e = response.error.unwrap();
        return Err((2, format!("{}: {}", e.code, e.message)));
    }
    if a.output_mode == "json" {
        let mut w = output_writer(a, false).map_err(ioerr)?;
        writeln!(w, "{}", serde_json::to_string(&response).unwrap()).map_err(ioerr)?;
        return Ok(());
    }
    if tool == "json" && operation == "validate" {
        return Ok(());
    }
    for warning in &response.warnings {
        eprintln!("Warning: {warning}");
    }
    write_output(
        a,
        response.output.unwrap(),
        ["base64", "hex"].contains(&tool),
    )
    .map_err(ioerr)
}
fn input_reader(a: &Args) -> io::Result<Box<dyn Read>> {
    if let Some(p) = a.input.first() {
        if p.as_os_str() != "-" {
            return Ok(Box::new(fs::File::open(p)?));
        }
    }
    Ok(Box::new(io::stdin()))
}
fn output_writer(a: &Args, binary: bool) -> io::Result<Box<dyn Write>> {
    if let Some(p) = &a.output {
        if a.input
            .iter()
            .chain(a.password_file.iter())
            .chain(a.new_password_file.iter())
            .any(|input| {
                input == p
                    || same_file(input, p)
                    || (input
                        .canonicalize()
                        .ok()
                        .zip(p.canonicalize().ok())
                        .is_some_and(|(a, b)| a == b))
            })
        {
            return Err(io::Error::other(
                "Input and output must use different paths",
            ));
        };
        return Ok(Box::new(
            OpenOptions::new()
                .write(true)
                .create(true)
                .truncate(a.force)
                .create_new(!a.force)
                .open(p)?,
        ));
    };
    if binary && io::stdout().is_terminal() {
        return Err(io::Error::other(
            "Use --output or redirection for binary output",
        ));
    };
    Ok(Box::new(io::stdout()))
}
fn write_output(a: &Args, o: Output, exact: bool) -> io::Result<()> {
    let bytes = if let Some(b) = o.binary {
        base64::engine::general_purpose::STANDARD
            .decode(b)
            .map_err(io::Error::other)?
    } else {
        let mut b = o.text.into_bytes();
        if !exact && !b.ends_with(b"\n") {
            b.push(b'\n')
        };
        b
    };
    let mut w = output_writer(
        a,
        o.media_type
            .as_ref()
            .is_some_and(|m| !m.starts_with("text/")),
    )?;
    match w.write_all(&bytes) {
        Err(e) if e.kind() == io::ErrorKind::BrokenPipe => Ok(()),
        v => v,
    }
}

fn same_file(a: &std::path::Path, b: &std::path::Path) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        if let Ok((a, b)) = fs::metadata(a).and_then(|a| fs::metadata(b).map(|b| (a, b))) {
            return a.dev() == b.dev() && a.ino() == b.ino();
        }
    }
    false
}
