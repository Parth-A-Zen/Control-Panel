fn main() {
    // Named here, so that only what capabilities/pages.json allows can be called.
    let commands = &[
        "disk_list", "disk_has", "disk_about", "disk_read", "disk_make", "disk_move", "disk_remove", "disk_start", "disk_add", "disk_end", "disk_stop", "pick", "close", "tell", "untell",
    ];
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(commands))).unwrap();
}
