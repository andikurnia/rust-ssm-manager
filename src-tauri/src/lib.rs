pub mod aws;
pub mod pty;

use aws::instances::SsmInstance;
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

/// Region precedence lives in Rust so the UI and the API calls cannot disagree.
#[tauri::command]
fn effective_region(profile: Option<String>, selected: Option<String>) -> String {
    let profile_region = profile
        .as_deref()
        .and_then(aws::profiles::region_of)
        .or_else(|| aws::profiles::region_of("default"));

    aws::client::region_for(selected.as_deref(), profile_region.as_deref())
}

#[tauri::command]
async fn list_instances(profile: String, region: Option<String>) -> Result<Vec<SsmInstance>, String> {
    let profile_region = aws::profiles::region_of(&profile);
    let region = aws::client::region_for(region.as_deref(), profile_region.as_deref());

    aws::instances::list(&profile, &region).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(pty::PtyRegistry::default())
        .invoke_handler(tauri::generate_handler![
            aws_env,
            list_profiles,
            check_profile,
            effective_region,
            list_instances,
            pty::start_session,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_kill,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
