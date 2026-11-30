pub mod aws;

use aws::{AwsEnv, Profile, ProfileCheck};

#[tauri::command]
fn aws_env() -> AwsEnv {
    aws::env_info()
}

#[tauri::command]
fn list_profiles() -> Result<Vec<Profile>, String> {
    aws::list()
}

#[tauri::command]
fn check_profile(name: String) -> Result<ProfileCheck, String> {
    aws::check(&name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            aws_env,
            list_profiles,
            check_profile
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
