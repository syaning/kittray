use super::*;

pub fn run(a: &Args, tool: &str, operation: &str, mut options: Value) -> Result<(), (i32, String)> {
    if a.batch || a.text.is_some() {
        return Err((
            2,
            "PDF tools use --input files or stdin; --batch and --text are not supported".into(),
        ));
    }
    let map = options.as_object_mut().unwrap();
    map.remove("files");
    for (key, path) in [
        ("password", &a.password_file),
        ("newPassword", &a.new_password_file),
    ] {
        if let Some(path) = path {
            let mut bytes = vec![];
            fs::File::open(path)
                .map_err(|e| (3, e.to_string()))?
                .take(1025)
                .read_to_end(&mut bytes)
                .map_err(|e| (3, e.to_string()))?;
            if bytes.len() > 1024 {
                return Err((2, "PDF password files must not exceed 1024 bytes".into()));
            }
            let text = String::from_utf8(bytes).map_err(|e| (2, e.to_string()))?;
            let value = text
                .strip_suffix("\r\n")
                .or_else(|| text.strip_suffix('\n'))
                .unwrap_or(&text);
            map.insert(key.into(), Value::String(value.into()));
        }
    }
    if a.input.len() > 50 || (a.input.len() > 1 && a.input.iter().any(|p| p.as_os_str() == "-")) {
        return Err((
            2,
            "PDF tools accept at most 50 file paths; stdin can only be used alone".into(),
        ));
    }
    let paths = if a.input.is_empty() {
        vec![PathBuf::from("-")]
    } else {
        a.input.clone()
    };
    if a.input.is_empty() && io::stdin().is_terminal() {
        return Err((2, "Choose PDF inputs with --input or a pipe".into()));
    }
    let mut files = vec![];
    let mut total = 0;
    for path in paths {
        let mut reader: Box<dyn Read> = if path.as_os_str() == "-" {
            Box::new(io::stdin())
        } else {
            let metadata = fs::metadata(&path).map_err(|e| (3, e.to_string()))?;
            if !metadata.is_file() {
                return Err((2, "PDF inputs must be regular files".into()));
            }
            Box::new(fs::File::open(&path).map_err(|e| (3, e.to_string()))?)
        };
        let mut bytes = vec![];
        reader
            .by_ref()
            .take(32 * 1024 * 1024 + 1)
            .read_to_end(&mut bytes)
            .map_err(|e| (3, e.to_string()))?;
        total += bytes.len();
        if bytes.len() > 32 * 1024 * 1024 || total > 64 * 1024 * 1024 {
            return Err((
                2,
                "PDF inputs are limited to 32 MiB per file and 64 MiB in total".into(),
            ));
        }
        files.push(json!({"name":path.file_name().unwrap_or_default().to_string_lossy(),"bytes":base64::engine::general_purpose::STANDARD.encode(bytes)}));
    }
    map.insert("files".into(), Value::Array(files));
    let response = kittray_core::execute(Request {
        locale: "en".into(),
        tool: tool.into(),
        op: operation.into(),
        input: String::new(),
        secondary: String::new(),
        options,
        bytes: None,
        now: None,
    });
    if !response.ok {
        return Err((2, response.error.unwrap().message));
    }
    if a.output_mode == "json" {
        let mut writer = output_writer(a, false).map_err(|e| (3, e.to_string()))?;
        writeln!(writer, "{}", serde_json::to_string(&response).unwrap())
            .map_err(|e| (3, e.to_string()))?;
    } else {
        for warning in response.warnings {
            eprintln!("Warning: {warning}")
        }
        write_output(a, response.output.unwrap(), false).map_err(|e| (3, e.to_string()))?;
    }
    Ok(())
}
