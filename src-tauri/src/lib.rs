#[cfg(feature = "desktop")]
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    open::that(&url).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_shell::init());

    #[cfg(feature = "desktop")]
    {
        builder = builder.invoke_handler(tauri::generate_handler![open_url]);
    }

    builder
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
