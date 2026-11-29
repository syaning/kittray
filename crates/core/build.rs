use std::{env, fs, path::PathBuf};

fn main() {
    let root =
        PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap()).join("../../shared/i18n/locales");
    println!("cargo:rerun-if-changed={}", root.display());
    let mut entries = Vec::new();
    for entry in fs::read_dir(root).unwrap() {
        let entry = entry.unwrap();
        let locale = entry.file_name().to_string_lossy().into_owned();
        let path = entry.path().join("core.json");
        if entry.path().is_dir() && path.exists() {
            println!("cargo:rerun-if-changed={}", path.display());
            entries.push(format!(
                "({locale:?}, include_str!({:?}))",
                path.canonicalize().unwrap().to_string_lossy()
            ));
        }
    }
    entries.sort();
    let generated = format!(
        "static DICTIONARIES: &[(&str, &str)] = &[{}];",
        entries.join(",")
    );
    fs::write(
        PathBuf::from(env::var("OUT_DIR").unwrap()).join("i18n_catalogs.rs"),
        generated,
    )
    .unwrap();
}
