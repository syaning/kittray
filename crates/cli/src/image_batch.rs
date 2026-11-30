use super::*;
use std::collections::HashSet;

pub fn run(a: &Args, tool: &str, operation: &str, options: Value) -> Result<(), (i32, String)> {
    if !["image-convert", "image-compress", "image-icon"].contains(&tool) {
        return Err((2, "Multiple inputs and --batch are supported by image conversion, compression, and icon tools".into()));
    }
    if a.input.is_empty()
        || a.input.len() > 100
        || a.input.iter().any(|p| p.as_os_str() == "-")
        || a.text.is_some()
    {
        return Err((
            2,
            "Image batches require 1–100 file paths; stdin and --text are not batch inputs".into(),
        ));
    }
    let mut entries = vec![];
    let mut reports = vec![];
    let mut names = HashSet::new();
    let mut total_input = 0u64;
    let mut total_output = 0usize;
    let mut failed = 0;
    for (index, path) in a.input.iter().enumerate() {
        let name = path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .to_string();
        if a.output_mode != "json" {
            eprintln!("[{}/{}] {name}", index + 1, a.input.len());
        }
        let result = (|| -> Result<(Output, Vec<String>), String> {
            let metadata = fs::metadata(path).map_err(|e| e.to_string())?;
            if !metadata.is_file() {
                return Err("Image batch inputs must be regular files".into());
            }
            let length = metadata.len();
            if length > 64 * 1024 * 1024 {
                return Err("Input exceeds the 64 MiB limit".into());
            }
            total_input = total_input.saturating_add(length);
            if total_input > 128 * 1024 * 1024 {
                return Err("Image batch inputs exceed the 128 MiB limit".into());
            }
            let mut bytes = vec![];
            fs::File::open(path)
                .map_err(|e| e.to_string())?
                .take(64 * 1024 * 1024 + 1)
                .read_to_end(&mut bytes)
                .map_err(|e| e.to_string())?;
            if bytes.len() > 64 * 1024 * 1024 {
                return Err("Input exceeds the 64 MiB limit".into());
            }
            let response = kittray_core::execute(Request {
                locale: "en".into(),
                tool: tool.into(),
                op: operation.into(),
                input: String::new(),
                secondary: String::new(),
                options: options.clone(),
                bytes: Some(base64::engine::general_purpose::STANDARD.encode(bytes)),
                now: a.now.clone(),
            });
            if response.ok {
                Ok((response.output.unwrap(), response.warnings))
            } else {
                Err(response.error.unwrap().message)
            }
        })();
        match result {
            Ok((output, warnings)) => {
                let extension = output
                    .file_name
                    .as_deref()
                    .and_then(|n| n.rsplit('.').next())
                    .unwrap_or("png");
                let stem: String = path
                    .file_stem()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .chars()
                    .filter(|c| !c.is_control() && !"/\\:<>\"|?*".contains(*c))
                    .take(100)
                    .collect();
                let stem = stem.trim_matches([' ', '.']);
                let stem = if stem.is_empty() { "image" } else { stem };
                let mut name = format!("{stem}-converted.{extension}");
                let mut suffix = 2;
                while !names.insert(name.to_lowercase()) {
                    name = format!("{stem}-converted-{suffix}.{extension}");
                    suffix += 1;
                }
                let binary = base64::engine::general_purpose::STANDARD
                    .decode(output.binary.unwrap_or_default())
                    .map_err(|e| (2, e.to_string()))?;
                if total_output + binary.len() > 120 * 1024 * 1024 {
                    failed += 1;
                    reports.push(json!({"input":path.file_name().unwrap_or_default().to_string_lossy(),"ok":false,"error":"Image batch output exceeds the 120 MiB limit"}));
                    continue;
                }
                total_output += binary.len();
                reports.push(json!({"input":path.file_name().unwrap_or_default().to_string_lossy(),"output":name,"ok":true,"data":output.data,"warnings":warnings}));
                entries.push((name, binary));
            }
            Err(error) => {
                failed += 1;
                reports.push(json!({"input":name,"ok":false,"error":error}));
            }
        }
    }
    let report = json!({"total":a.input.len(),"succeeded":a.input.len()-failed,"failed":failed,"files":reports});
    entries.push((
        "report.json".into(),
        serde_json::to_vec_pretty(&report).unwrap(),
    ));
    let zip = kittray_core::archive::store_zip(entries).map_err(|e| (2, e.to_string()))?;
    let mut output = Output::binary(&zip, "application/zip", "kittray-images.zip");
    output.data = Some(report);
    if a.output_mode == "json" {
        let response = Response {
            ok: failed == 0,
            output: Some(output),
            error: if failed > 0 {
                Some(kittray_core::ToolError {
                    code: "PARTIAL_FAILURE".into(),
                    message: format!("{failed} image files failed; see the batch report"),
                })
            } else {
                None
            },
            warnings: vec![],
        };
        writeln!(
            output_writer(a, false).map_err(|e| (3, e.to_string()))?,
            "{}",
            serde_json::to_string(&response).unwrap()
        )
        .map_err(|e| (3, e.to_string()))?;
    } else {
        write_output(a, output, true).map_err(|e| (3, e.to_string()))?;
        eprintln!(
            "{} succeeded, {failed} failed. See report.json in the ZIP.",
            a.input.len() - failed
        );
    }
    if failed > 0 {
        Err((2, String::new()))
    } else {
        Ok(())
    }
}
