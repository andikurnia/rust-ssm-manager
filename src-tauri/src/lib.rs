pub mod aws;
pub mod launch;
pub mod pty;

use aws::instances::{InstancePage, SsmInstance};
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
fn region_for(profile: Option<&str>, selected: Option<&str>) -> String {
    let profile_region = profile.and_then(aws::profiles::region_of);

    aws::client::region_for(selected, profile_region.as_deref())
}

#[tauri::command]
fn effective_region(profile: Option<String>, selected: Option<String>) -> String {
    region_for(profile.as_deref(), selected.as_deref())
}

/// One window of instances, plus the cursor for the next one.
#[tauri::command]
async fn list_instances(
    profile: String,
    region: Option<String>,
    cursor: Option<String>,
    limit: i32,
) -> Result<InstancePage, String> {
    let region = region_for(Some(&profile), region.as_deref());

    aws::instances::page(&profile, &region, cursor.as_deref(), limit).await
}

/// Complete search results: the backend pages the whole fleet, so the answer
/// does not depend on how much the UI has loaded so far.
#[tauri::command]
async fn search_instances(
    profile: String,
    region: Option<String>,
    query: String,
) -> Result<Vec<SsmInstance>, String> {
    let region = region_for(Some(&profile), region.as_deref());

    aws::instances::search(&profile, &region, &query).await
}

/// Opens the user's default terminal with this profile's sign-in command.
///
/// The profile *name* comes in, not the command: `launch_command_for` rebuilds
/// it from configuration and refuses names that are not shell-safe, so this
/// cannot be used to run something arbitrary.
#[tauri::command]
fn open_login_terminal(profile: String) -> Result<(), String> {
    let command = aws::profiles::launch_command_for(&profile)
        .ok_or_else(|| format!("profile '{profile}' has no command that could sign it in"))?;

    launch::open_default_terminal(&command)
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
            search_instances,
            open_login_terminal,
            pty::start_session,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_kill,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
