//! The native shell. It only hosts the web app: reading and dictionary lookups
//! run in the page, so the website and the Android app behave the same.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("failed to start Glosso");
}
