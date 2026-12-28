use std::{env, fs, path::Path};

fn embed(root: &Path, dir: &Path, table: &mut String) {
    for entry in fs::read_dir(dir).unwrap() {
        let entry = entry.unwrap();
        let path = entry.path();
        let kind = entry.file_type().unwrap();
        if kind.is_dir() {
            embed(root, &path, table);
        } else if kind.is_file() {
            let relative = path.strip_prefix(root).unwrap();
            table.push_str(&format!("({relative:?}, include_bytes!({path:?})),\n"));
        }
    }
}

fn main() {
    // Keep single-executable distributions self-contained too.
    let root = env::current_dir().unwrap().join("../../extension/dist");
    let mut table = String::from("&[\n");
    for name in ["chrome-mv3", "firefox-mv2"] {
        let dir = root.join(name);
        println!("cargo:rerun-if-changed={}", dir.display());
        if dir.join("manifest.json").is_file() {
            embed(&root, &dir, &mut table);
        } else if env::var("PROFILE").unwrap() == "release" {
            panic!("Build browser extensions first with npm --prefix apps/extension run build:all");
        }
    }
    table.push(']');
    fs::write(
        Path::new(&env::var_os("OUT_DIR").unwrap()).join("extensions.rs"),
        table,
    )
    .unwrap();

    // Icons of the links and files FDownly opens. The numbers are used in
    // src/torrent_links.rs. They must be above 32512, the app's own icon:
    // Windows shows the lowest one for the program.
    let icons = env::current_dir().unwrap().join("icons/files");
    let mut resources = String::new();
    for (id, name) in [(32601, "magnet.ico"), (32602, "torrent.ico")] {
        let path = icons.join(name);
        println!("cargo:rerun-if-changed={}", path.display());
        let path = path.display().to_string().replace('\\', "/");
        resources.push_str(&format!("{id} ICON \"{path}\"\n"));
    }
    let windows = tauri_build::WindowsAttributes::new().append_rc_content(resources);
    tauri_build::try_build(tauri_build::Attributes::new().windows_attributes(windows))
        .expect("failed to run the Tauri build script");
}
