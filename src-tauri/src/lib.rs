pub mod aws;
pub mod launch;
pub mod pty;

use aws::instances::{InstancePage, SsmInstance};
use aws::{AwsEnv, Profile, ProfileCheck};
use serde::Serialize;

/// What the background reachability probe found, in the three states the
/// frontend acts on: show the banner, route the refusal, or stay quiet.
#[derive(Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ProbeState {
    Ok,
    Unreachable,
    Auth,
}

#[derive(Serialize)]
pub struct ProbeResult {
    pub state: ProbeState,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}

#[tauri::command]
fn aws_env() -> AwsEnv {
    aws::env_info()
}

#[tauri::command]
fn list_profiles() -> Result<Vec<Profile>, String> {
    aws::list()
}

#[tauri::command]
fn check_profile(name: String, lang: String) -> Result<ProfileCheck, String> {
    aws::check(&name, aws::i18n::Lang::from_tag(&lang))
}

/// The OS's preferred locale ("ja-JP", "en-US", …), read through sys-locale
/// so each platform answers from its own native API.
#[tauri::command]
fn system_locale() -> String {
    sys_locale::get_locale().unwrap_or_default()
}

/// Deletes the profile's cached session tokens so the app can log out the
/// same way `aws sso logout` does.
#[tauri::command]
fn logout_profile(name: String) -> Result<usize, String> {
    aws::logout(&name)
}

/// Installed tools plus this machine's OS/arch, for the login view's
/// dependency card. `async` so running `aws --version` never blocks the
/// webview's thread.
#[tauri::command(async)]
fn dependency_info() -> aws::deps::DependencyInfo {
    aws::deps::info()
}

/// Opens one of the AWS download/docs links in the default browser. The
/// allowlist lives in `launch`, so this cannot open arbitrary URLs.
#[tauri::command(async)]
fn open_url(url: String) -> Result<(), String> {
    launch::open_url(&url)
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

/// The regions the profile's account can use, for the picker. Read after
/// sign-in so the list reflects the account rather than a bundled table;
/// `Err` means "keep the bundled list".
#[tauri::command]
async fn list_regions(profile: String) -> Result<Vec<String>, String> {
    let region = region_for(Some(&profile), None);

    aws::regions::available(&profile, &region).await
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

/// The background reachability probe: one cheap call that proves this profile
/// can talk to AWS right now. A refusal that AWS *answered* still proves the
/// network is fine, so only transport failures report `unreachable`.
#[tauri::command]
async fn probe_aws(profile: String, region: Option<String>) -> ProbeResult {
    let region = region_for(Some(&profile), region.as_deref());

    match aws::instances::probe(&profile, &region).await {
        Ok(()) => ProbeResult {
            state: ProbeState::Ok,
            detail: None,
        },
        Err(aws::client::ProbeFailure::Unreachable(detail)) => ProbeResult {
            state: ProbeState::Unreachable,
            detail: Some(detail),
        },
        Err(aws::client::ProbeFailure::Auth(detail)) => ProbeResult {
            state: ProbeState::Auth,
            detail: Some(detail),
        },
        // AWS answered and said no — reachability is proven either way.
        Err(aws::client::ProbeFailure::Service { .. }) => ProbeResult {
            state: ProbeState::Ok,
            detail: None,
        },
    }
}

/// The `aws ssm start-session` command for a terminal the user opens
/// themselves. Pure and I/O-free, so it can be shown in a confirmation dialog
/// before anything is launched.
#[tauri::command]
fn connect_command(profile: String, region: String, target: String) -> Result<String, String> {
    aws::session::connect_command(&profile, &region, &target)
}

/// Opens the OS default terminal with that command.
///
/// The three identifiers come in, never the command — it is rebuilt here from
/// the same validated inputs, so this endpoint cannot run something arbitrary.
#[tauri::command]
fn open_connect_terminal(profile: String, region: String, target: String) -> Result<(), String> {
    let command = aws::session::connect_command(&profile, &region, &target)?;

    // The CLI shells out to the plugin, so a missing one is caught here rather
    // than surfacing as noise in a terminal window.
    aws::session::find_plugin().ok_or_else(aws::session::plugin_missing_message)?;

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
            system_locale,
            logout_profile,
            dependency_info,
            open_url,
            effective_region,
            list_regions,
            list_instances,
            search_instances,
            probe_aws,
            connect_command,
            open_connect_terminal,
            pty::start_session,
            pty::run_sign_in,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_kill,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
