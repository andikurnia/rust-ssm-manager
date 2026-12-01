//! Reads the local AWS CLI configuration and reports what this machine can
//! authenticate with.
//!
//! Read-only by design: nothing in this module writes to `~/.aws`.

use std::collections::BTreeMap;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use base64::Engine;
use serde::Serialize;
use serde_json::Value;

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum ProfileKind {
    /// `aws login` session (`login_session` in the profile)
    Login,
    /// `aws_access_key_id` + `aws_secret_access_key`
    Static,
    /// Legacy SSO block with `sso_start_url` inlined in the profile
    Sso,
    /// Profile that references a `[sso-session ...]` block
    SsoSession,
    /// `role_arn` + `source_profile` (or `credential_source`)
    AssumeRole,
    /// Profile exists but has no way to get credentials
    Incomplete,
}

#[derive(Serialize, Clone, Debug)]
pub struct Profile {
    pub name: String,
    pub kind: ProfileKind,
    pub region: Option<String>,
    pub sso_start_url: Option<String>,
    pub sso_region: Option<String>,
    pub sso_session: Option<String>,
    pub sso_account_id: Option<String>,
    pub sso_role_name: Option<String>,
    /// Account this profile targets, when derivable from configuration.
    pub account_id: Option<String>,
    pub login_session: Option<String>,
    pub role_arn: Option<String>,
    pub source_profile: Option<String>,
    pub credential_source: Option<String>,
    pub has_static_credentials: bool,
    pub in_config: bool,
    pub in_credentials: bool,
}

impl Profile {
    fn empty(name: &str) -> Self {
        Self {
            name: name.to_string(),
            kind: ProfileKind::Incomplete,
            region: None,
            sso_start_url: None,
            sso_region: None,
            sso_session: None,
            sso_account_id: None,
            sso_role_name: None,
            account_id: None,
            login_session: None,
            role_arn: None,
            source_profile: None,
            credential_source: None,
            has_static_credentials: false,
            in_config: false,
            in_credentials: false,
        }
    }
}

#[derive(Serialize, Debug)]
pub struct AwsEnv {
    pub config_path: String,
    pub credentials_path: String,
    pub config_exists: bool,
    pub credentials_exists: bool,
}

#[derive(Serialize, Debug)]
pub struct ProfileCheck {
    pub name: String,
    pub kind: ProfileKind,
    /// True when this profile can produce credentials without extra setup.
    pub ready: bool,
    pub headline: String,
    pub notes: Vec<String>,
    /// Ordered instructions for getting this profile authenticated.
    ///
    /// Separate from `notes`: notes say what is wrong, these say what to do.
    pub sign_in_steps: Vec<String>,
    /// The command a helper button should run, when the fix is a CLI command
    /// we are willing to hand to a shell. `None` for chains repaired by editing
    /// a config file, and for names that are not shell-safe.
    pub launch_command: Option<String>,
    pub token_expires_at: Option<String>,
}

type Section = BTreeMap<String, String>;
type Sections = BTreeMap<String, Section>;

// ---------------------------------------------------------------- file access

fn home_dir() -> Option<PathBuf> {
    let var = if cfg!(windows) { "USERPROFILE" } else { "HOME" };
    env::var_os(var).map(PathBuf::from)
}

/// Where configuration and cached tokens live on this machine.
///
/// Resolved once and passed down rather than re-read at every use, which also
/// lets tests point the whole pipeline at a temporary directory instead of the
/// real `~/.aws`.
#[derive(Clone, Debug)]
pub struct Paths {
    pub config: PathBuf,
    pub credentials: PathBuf,
    /// The AWS directory itself; `sso/cache` and `login/cache` hang off it.
    pub aws_dir: PathBuf,
}

impl Paths {
    /// The real locations, honouring `AWS_CONFIG_FILE` and
    /// `AWS_SHARED_CREDENTIALS_FILE` exactly as the AWS CLI does.
    pub fn detect() -> Self {
        let aws_dir = home_dir()
            .map(|home| home.join(".aws"))
            .unwrap_or_else(|| PathBuf::from(".aws"));

        Self {
            config: env::var_os("AWS_CONFIG_FILE")
                .map(PathBuf::from)
                .unwrap_or_else(|| aws_dir.join("config")),
            credentials: env::var_os("AWS_SHARED_CREDENTIALS_FILE")
                .map(PathBuf::from)
                .unwrap_or_else(|| aws_dir.join("credentials")),
            aws_dir,
        }
    }

    /// An explicit set, for tests and for callers that resolve paths themselves.
    pub fn at(
        config: impl Into<PathBuf>,
        credentials: impl Into<PathBuf>,
        aws_dir: impl Into<PathBuf>,
    ) -> Self {
        Self {
            config: config.into(),
            credentials: credentials.into(),
            aws_dir: aws_dir.into(),
        }
    }

    fn sso_cache(&self) -> PathBuf {
        self.aws_dir.join("sso").join("cache")
    }

    fn login_cache(&self) -> PathBuf {
        self.aws_dir.join("login").join("cache")
    }
}

pub fn env_info() -> AwsEnv {
    env_info_at(&Paths::detect())
}

pub fn env_info_at(paths: &Paths) -> AwsEnv {
    AwsEnv {
        config_path: paths.config.display().to_string(),
        config_exists: paths.config.is_file(),
        credentials_path: paths.credentials.display().to_string(),
        credentials_exists: paths.credentials.is_file(),
    }
}

fn read_sections(path: &Path) -> Sections {
    fs::read_to_string(path)
        .map(|text| parse_ini(&text))
        .unwrap_or_default()
}

/// Minimal INI reader for the AWS config/credentials format.
///
/// Handles `[section]` headers, `key = value` pairs, `#`/`;` comments and
/// indented sub-keys (the value is flattened into the section).
fn parse_ini(content: &str) -> Sections {
    let mut sections: Sections = Sections::new();
    let mut current: Option<String> = None;

    for raw in content.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with('#') || line.starts_with(';') {
            continue;
        }

        if let Some(inner) = line.strip_prefix('[').and_then(|l| l.strip_suffix(']')) {
            let name = inner.trim().to_string();
            sections.entry(name.clone()).or_default();
            current = Some(name);
            continue;
        }

        let Some((key, value)) = line.split_once('=') else {
            continue;
        };
        let key = key.trim().to_ascii_lowercase();
        if key.is_empty() {
            continue;
        }
        if let Some(section) = current.as_ref() {
            sections
                .entry(section.clone())
                .or_default()
                .insert(key, value.trim().to_string());
        }
    }

    sections
}

// ------------------------------------------------------------------- profiles

struct ConfigFiles {
    config: Sections,
    credentials: Sections,
}

fn load_files() -> ConfigFiles {
    load_files_at(&Paths::detect())
}

fn load_files_at(paths: &Paths) -> ConfigFiles {
    ConfigFiles {
        config: read_sections(&paths.config),
        credentials: read_sections(&paths.credentials),
    }
}

fn is_sso_session_section(section: &str) -> bool {
    section.starts_with("sso-session ")
}

fn is_other_section(section: &str) -> bool {
    section == "plugins" || section.starts_with("services ")
}

/// Profile name for a `~/.aws/config` section, or `None` for non-profile
/// sections such as `[sso-session x]` and `[services x]`.
fn config_profile_name(section: &str) -> Option<&str> {
    if is_sso_session_section(section) || is_other_section(section) {
        None
    } else if let Some(rest) = section.strip_prefix("profile ") {
        Some(rest.trim())
    } else {
        Some(section)
    }
}

fn build_profiles(files: &ConfigFiles) -> Vec<Profile> {
    let mut profiles: BTreeMap<String, Profile> = BTreeMap::new();

    let sessions: BTreeMap<&str, &Section> = files
        .config
        .iter()
        .filter(|(section, _)| is_sso_session_section(section))
        .map(|(section, values)| {
            let name = section.trim_start_matches("sso-session ").trim();
            (name, values)
        })
        .collect();

    for (section, values) in &files.config {
        let Some(name) = config_profile_name(section) else {
            continue;
        };
        let profile = profiles
            .entry(name.to_string())
            .or_insert_with(|| Profile::empty(name));
        profile.in_config = true;
        apply_values(profile, values);
    }

    for (name, values) in &files.credentials {
        let profile = profiles
            .entry(name.clone())
            .or_insert_with(|| Profile::empty(name));
        profile.in_credentials = true;
        apply_values(profile, values);
    }

    for profile in profiles.values_mut() {
        // Fill in the start URL/region from the referenced SSO session so the
        // UI never has to resolve `sso_session` itself.
        if let Some(session_name) = profile.sso_session.as_deref()
            && let Some(session) = sessions.get(session_name)
        {
            if profile.sso_start_url.is_none() {
                profile.sso_start_url = session.get("sso_start_url").cloned();
            }
            if profile.sso_region.is_none() {
                profile.sso_region = session.get("sso_region").cloned();
            }
        }
        profile.kind = classify(profile);
        profile.account_id = derive_account_id(profile);
    }

    let mut out: Vec<Profile> = profiles.into_values().collect();
    // `default` first, then alphabetical.
    out.sort_by_key(|p| (p.name != "default", p.name.clone()));
    out
}

fn apply_values(profile: &mut Profile, values: &Section) {
    let get = |key: &str| values.get(key).cloned().filter(|v| !v.is_empty());

    profile.region = profile.region.take().or_else(|| get("region"));
    profile.sso_start_url = profile
        .sso_start_url
        .take()
        .or_else(|| get("sso_start_url"));
    profile.sso_region = profile.sso_region.take().or_else(|| get("sso_region"));
    profile.sso_session = profile.sso_session.take().or_else(|| get("sso_session"));
    profile.sso_account_id = profile
        .sso_account_id
        .take()
        .or_else(|| get("sso_account_id"));
    profile.sso_role_name = profile
        .sso_role_name
        .take()
        .or_else(|| get("sso_role_name"));
    profile.login_session = profile
        .login_session
        .take()
        .or_else(|| get("login_session"));
    profile.role_arn = profile.role_arn.take().or_else(|| get("role_arn"));
    profile.source_profile = profile
        .source_profile
        .take()
        .or_else(|| get("source_profile"));
    profile.credential_source = profile
        .credential_source
        .take()
        .or_else(|| get("credential_source"));

    let has_key = values.contains_key("aws_access_key_id");
    let has_secret = values.contains_key("aws_secret_access_key");
    profile.has_static_credentials |= has_key && has_secret;
}

fn classify(profile: &Profile) -> ProfileKind {
    if profile.login_session.is_some() {
        ProfileKind::Login
    } else if profile.sso_session.is_some() {
        ProfileKind::SsoSession
    } else if profile.sso_start_url.is_some() {
        ProfileKind::Sso
    } else if profile.role_arn.is_some() {
        ProfileKind::AssumeRole
    } else if profile.has_static_credentials {
        ProfileKind::Static
    } else {
        ProfileKind::Incomplete
    }
}

/// SSO profiles carry the account outright; role and login profiles carry an
/// ARN with the account in its fifth colon-separated field.
fn derive_account_id(profile: &Profile) -> Option<String> {
    profile
        .sso_account_id
        .clone()
        .or_else(|| {
            profile
                .role_arn
                .as_deref()
                .and_then(arn_account)
                .map(str::to_string)
        })
        .or_else(|| {
            profile
                .login_session
                .as_deref()
                .and_then(arn_account)
                .map(str::to_string)
        })
}

/// `arn:<partition>:<service>:<region>:<account>:<rest>` -> account.
fn arn_account(arn: &str) -> Option<&str> {
    let account = arn.split(':').nth(4)?;
    (!account.is_empty()).then_some(account)
}

pub fn list() -> Result<Vec<Profile>, String> {
    list_at(&Paths::detect())
}

pub fn list_at(paths: &Paths) -> Result<Vec<Profile>, String> {
    Ok(build_profiles(&load_files_at(paths)))
}

/// The `region` a profile declares, if any.
pub fn region_of(name: &str) -> Option<String> {
    build_profiles(&load_files())
        .into_iter()
        .find(|profile| profile.name == name)
        .and_then(|profile| profile.region)
}

pub fn check(name: &str) -> Result<ProfileCheck, String> {
    check_at(&Paths::detect(), name)
}

pub fn check_at(paths: &Paths, name: &str) -> Result<ProfileCheck, String> {
    let profiles = build_profiles(&load_files_at(paths));
    let profile = profiles
        .iter()
        .find(|p| p.name == name)
        .ok_or_else(|| format!("profile '{name}' not found"))?;

    let mut notes = Vec::new();
    let mut ready = false;
    let headline: String;
    let mut token_expires_at = None;

    match profile.kind {
        ProfileKind::Login => match profile.login_session.as_deref() {
            Some(session_arn) => match login_token(paths, session_arn) {
                Some(token) if token.is_valid || token.can_refresh => {
                    ready = true;
                    headline = "Signed in with `aws login`".to_string();
                    if token.is_valid {
                        notes.push(format!("Access token valid until {}.", token.expires_at));
                    } else {
                        notes.push(format!(
                            "Access token expired at {}; a refresh token is present and will be \
                             tried on the next call. If that fails, run `aws login --profile {}`.",
                            token.expires_at, profile.name
                        ));
                    }
                    token_expires_at = Some(token.expires_at);
                }
                Some(token) => {
                    headline = "`aws login` session expired".to_string();
                    notes.push(format!("Expired at {}.", token.expires_at));
                    notes.push(format!(
                        "Run `aws login --profile {}` to sign in again.",
                        profile.name
                    ));
                    token_expires_at = Some(token.expires_at);
                }
                None => {
                    headline = "Not signed in".to_string();
                    notes.push("No cached `aws login` session matches this profile.".into());
                    notes.push(format!(
                        "Run `aws login --profile {}` to sign in.",
                        profile.name
                    ));
                }
            },
            None => {
                headline = "`login_session` is empty".to_string();
                notes.push(
                    "Remove the `login_session` line or set it to a valid session ARN.".into(),
                );
            }
        },
        ProfileKind::Static => {
            ready = true;
            headline = "Static access keys found".to_string();
            notes.push(
                "Credentials are stored in plain text in the shared credentials file.".into(),
            );
        }
        ProfileKind::Sso | ProfileKind::SsoSession => {
            match profile.sso_start_url.as_deref() {
                Some(url) if !url.is_empty() => match cached_token(paths, url) {
                    Some(token) if token.is_valid => {
                        ready = true;
                        headline = "SSO token cached".to_string();
                        notes.push(format!("Session valid until {}.", token.expires_at));
                        token_expires_at = Some(token.expires_at);
                    }
                    Some(token) => {
                        headline = "SSO token expired".to_string();
                        notes.push(format!("Expired at {}.", token.expires_at));
                        notes.push(login_hint(profile));
                        token_expires_at = Some(token.expires_at);
                    }
                    None => {
                        headline = "Not logged in".to_string();
                        notes.push("No cached SSO token for this start URL.".into());
                        notes.push(login_hint(profile));
                    }
                },
                _ => {
                    headline = "SSO configuration is incomplete".to_string();
                    notes.push("No `sso_start_url` could be resolved for this profile.".into());
                }
            }
            if profile.region.is_none() {
                notes.push("No default region set, so calls will need one explicitly.".into());
            }
        }
        ProfileKind::AssumeRole => {
            if let Some(source) = profile.source_profile.as_deref() {
                if profiles.iter().any(|p| p.name == source) {
                    ready = true;
                    headline = format!("Assumes a role via profile '{source}'");
                } else {
                    headline = "Broken assume-role chain".to_string();
                    notes.push(format!("`source_profile = {source}` is not defined."));
                }
            } else if profile.credential_source.is_some() {
                ready = true;
                headline = "Assumes a role via credential_source".to_string();
            } else {
                headline = "Broken assume-role chain".to_string();
                notes.push("Neither `source_profile` nor `credential_source` is set.".into());
            }
        }
        ProfileKind::Incomplete => {
            headline = "No credentials configured".to_string();
            notes.push(format!(
                "Add an SSO block or run `aws configure --profile {}`.",
                profile.name
            ));
        }
    }

    Ok(ProfileCheck {
        name: profile.name.clone(),
        kind: profile.kind,
        ready,
        headline,
        notes,
        sign_in_steps: sign_in_steps(profile),
        launch_command: launch_command(profile),
        token_expires_at,
    })
}

/// Deletes the cached session tokens behind this profile — the same effect as
/// `aws sso logout`, or signing out of `aws login`.
///
/// Returns how many cache files were removed. SSO tokens are shared by every
/// profile using the same start URL, so logging one out signs those out too,
/// exactly as the CLI would. Static keys and broken chains have no cached
/// session; they resolve to `Ok(0)` without touching anything.
pub fn logout(name: &str) -> Result<usize, String> {
    logout_at(&Paths::detect(), name)
}

pub fn logout_at(paths: &Paths, name: &str) -> Result<usize, String> {
    let profiles = build_profiles(&load_files_at(paths));
    let profile = profiles
        .iter()
        .find(|p| p.name == name)
        .ok_or_else(|| format!("profile '{name}' not found"))?;

    match profile.kind {
        ProfileKind::Login => {
            let Some(session_arn) = profile.login_session.as_deref() else {
                return Ok(0);
            };
            Ok(delete_cached_files(paths.login_cache(), |value| {
                value
                    .get("idToken")
                    .and_then(Value::as_str)
                    .and_then(jwt_claims)
                    .is_some_and(|claims| {
                        claims.get("session_arn").and_then(Value::as_str) == Some(session_arn)
                    })
            }))
        }
        ProfileKind::Sso | ProfileKind::SsoSession => {
            let Some(start_url) = profile
                .sso_start_url
                .as_deref()
                .filter(|url| !url.is_empty())
            else {
                return Ok(0);
            };
            Ok(delete_cached_files(paths.sso_cache(), |value| {
                value.get("startUrl").and_then(Value::as_str) == Some(start_url)
            }))
        }
        ProfileKind::Static | ProfileKind::AssumeRole | ProfileKind::Incomplete => Ok(0),
    }
}

/// Removes every `.json` in `dir` whose parsed contents satisfy `matches` and
/// returns how many files were deleted. Client registration files carry no
/// `startUrl` and other profiles' tokens never match, so both are left alone.
fn delete_cached_files(dir: PathBuf, matches: impl Fn(&Value) -> bool) -> usize {
    let Ok(reader) = fs::read_dir(dir) else {
        return 0;
    };

    let mut deleted = 0;
    for entry in reader.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let Ok(text) = fs::read_to_string(&path) else {
            continue;
        };
        let Ok(value) = serde_json::from_str::<Value>(&text) else {
            continue;
        };
        if matches(&value) && fs::remove_file(&path).is_ok() {
            deleted += 1;
        }
    }
    deleted
}

/// The CLI command that fixes this profile, when it is safe to hand to a shell.
///
/// `None` when the fix is editing a config file, or when the profile name
/// contains characters we will not interpolate into a command.
fn launch_command(profile: &Profile) -> Option<String> {
    if !shell_safe(&profile.name) {
        return None;
    }

    let name = &profile.name;

    match profile.kind {
        ProfileKind::Login => Some(format!("aws login --profile {name}")),

        ProfileKind::Sso | ProfileKind::SsoSession => Some(match profile.sso_session.as_deref() {
            Some(session) if shell_safe(session) => {
                format!("aws sso login --sso-session {session}")
            }
            // `--profile` also resolves a session-referencing profile, and is
            // the only option when the session name itself is not safe.
            _ => format!("aws sso login --profile {name}"),
        }),

        ProfileKind::Incomplete => Some(format!("aws configure --profile {name}")),

        // A broken chain is repaired in the config file, and static keys are
        // already usable — neither has a command to run.
        ProfileKind::AssumeRole | ProfileKind::Static => None,
    }
}

/// Characters we are willing to interpolate into a shell command.
pub(crate) fn shell_safe(value: &str) -> bool {
    !value.is_empty()
        && value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | '+' | '@'))
}

/// The launch command for a named profile.
///
/// Re-reads configuration rather than accepting a command, so the IPC surface
/// cannot be used to run something arbitrary.
pub fn launch_command_for(name: &str) -> Option<String> {
    launch_command_for_at(&Paths::detect(), name)
}

pub fn launch_command_for_at(paths: &Paths, name: &str) -> Option<String> {
    build_profiles(&load_files_at(paths))
        .iter()
        .find(|profile| profile.name == name)
        .and_then(launch_command)
}

fn login_hint(profile: &Profile) -> String {
    match profile.sso_session.as_deref() {
        Some(session) => format!("Run `aws sso login --sso-session {session}` to sign in."),
        None => format!("Run `aws sso login --profile {}` to sign in.", profile.name),
    }
}

/// Ordered, kind-specific instructions for authenticating this profile.
///
/// This app never signs anyone in — it only reads what the AWS CLI cached — so
/// every path leads back to a CLI command and a Refresh.
fn sign_in_steps(profile: &Profile) -> Vec<String> {
    let name = &profile.name;

    match profile.kind {
        // Static keys are always ready, so there is nothing to instruct.
        ProfileKind::Static => vec![],

        ProfileKind::Login => vec![
            "Install AWS CLI v2 if `aws --version` does not report it.".to_string(),
            format!("Run `aws login --profile {name}`; it opens a browser to sign in."),
            "Come back here and press Refresh.".to_string(),
        ],

        ProfileKind::Sso | ProfileKind::SsoSession => {
            let mut steps = Vec::new();

            // A start URL we could not resolve means the SSO block itself is
            // missing, which `aws configure sso` is what repairs.
            if profile.sso_start_url.is_none() {
                steps.push(format!(
                    "Run `aws configure sso --profile {name}` to register the start URL."
                ));
            }

            steps.push(match profile.sso_session.as_deref() {
                Some(session) => format!("Run `aws sso login --sso-session {session}` to sign in."),
                None => format!("Run `aws sso login --profile {name}` to sign in."),
            });
            steps.push("Come back here and press Refresh.".to_string());

            steps
        }

        ProfileKind::AssumeRole => vec![
            match profile.source_profile.as_deref() {
                Some(source) => format!(
                    "Make sure `source_profile = {source}` points at a profile that exists and \
                     can authenticate itself."
                ),
                None => {
                    "Set `source_profile`, or `credential_source`, on this profile.".to_string()
                }
            },
            "Fix the chain in your config file, then press Refresh.".to_string(),
        ],

        ProfileKind::Incomplete => vec![
            format!(
                "Run `aws configure --profile {name}` for access keys, or \
                 `aws configure sso --profile {name}` for SSO."
            ),
            "Press Refresh once the profile has credentials.".to_string(),
        ],
    }
}

// -------------------------------------------------------------- token cache

struct CachedToken {
    expires_at: String,
    is_valid: bool,
    /// `aws login` stores a refresh token, so an expired access token can be
    /// renewed without another browser round-trip.
    can_refresh: bool,
}

/// Looks in `~/.aws/sso/cache` for the newest cached token for `start_url`.
fn cached_token(paths: &Paths, start_url: &str) -> Option<CachedToken> {
    let dir = paths.sso_cache();
    let mut newest: Option<String> = None;

    for entry in fs::read_dir(dir).ok()? {
        let path = entry.ok()?.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let Ok(text) = fs::read_to_string(&path) else {
            continue;
        };
        let Ok(value) = serde_json::from_str::<Value>(&text) else {
            continue;
        };
        // Client registration files also live here; they have no startUrl.
        if value.get("startUrl").and_then(Value::as_str) != Some(start_url) {
            continue;
        }
        let Some(expires_at) = value.get("expiresAt").and_then(Value::as_str) else {
            continue;
        };
        if newest.as_deref().is_none_or(|current| expires_at > current) {
            newest = Some(expires_at.to_string());
        }
    }

    newest.map(|expires_at| {
        let is_valid = expires_at.as_str() > now_iso().as_str();
        CachedToken {
            expires_at,
            is_valid,
            can_refresh: false,
        }
    })
}

// ------------------------------------------------------------- login cache

/// `aws login` keeps its session in `~/.aws/login/cache`; the id token is a
/// JWT whose claims say which session ARN it belongs to and when it expires.
fn login_token(paths: &Paths, session_arn: &str) -> Option<CachedToken> {
    let dir = paths.login_cache();

    for entry in fs::read_dir(dir).ok()? {
        let path = entry.ok()?.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let Ok(text) = fs::read_to_string(&path) else {
            continue;
        };
        let Ok(value) = serde_json::from_str::<Value>(&text) else {
            continue;
        };
        let Some(claims) = value
            .get("idToken")
            .and_then(Value::as_str)
            .and_then(jwt_claims)
        else {
            continue;
        };
        if claims.get("session_arn").and_then(Value::as_str) != Some(session_arn) {
            continue;
        }
        let Some(exp) = claims.get("exp").and_then(Value::as_i64) else {
            continue;
        };
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);
        let can_refresh = value
            .get("refreshToken")
            .and_then(Value::as_str)
            .is_some_and(|token| !token.is_empty());
        return Some(CachedToken {
            expires_at: iso_from_epoch(exp),
            is_valid: exp > now,
            can_refresh,
        });
    }

    None
}

/// Decodes the payload segment of a JWT without verifying the signature.
fn jwt_claims(token: &str) -> Option<Value> {
    let payload = token.split('.').nth(1)?;
    let bytes = base64::engine::general_purpose::URL_SAFE_NO_PAD
        .decode(payload)
        .ok()?;
    serde_json::from_slice(&bytes).ok()
}

// ---------------------------------------------------------------------- time

/// Current UTC time as `YYYY-MM-DDTHH:MM:SSZ`, the format AWS writes in the
/// SSO cache, so plain string comparison gives the right answer.
fn now_iso() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    iso_from_epoch(secs)
}

pub(crate) fn iso_from_epoch(secs: i64) -> String {
    let days = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    let (year, month, day) = civil_from_days(days);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z",
        rem / 3600,
        (rem % 3600) / 60,
        rem % 60
    )
}

/// Days since the Unix epoch to a civil date (Howard Hinnant's algorithm).
fn civil_from_days(days: i64) -> (i64, i64, i64) {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let year = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    (if month <= 2 { year + 1 } else { year }, month, day)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_sections_and_keys() {
        let ini = r#"
# comment
[default]
region = us-east-1

[profile dev]
sso_session = corp
sso_account_id = 123456789012
sso_role_name = Admin

[sso-session corp]
sso_start_url = https://corp.awsapps.com/start
sso_region = eu-west-1
"#;
        let sections = parse_ini(ini);
        assert_eq!(sections.len(), 3);
        assert_eq!(sections["default"]["region"], "us-east-1");
        assert_eq!(sections["profile dev"]["sso_session"], "corp");
        assert_eq!(
            sections["sso-session corp"]["sso_start_url"],
            "https://corp.awsapps.com/start"
        );
    }

    #[test]
    fn ignores_non_profile_sections() {
        assert_eq!(config_profile_name("sso-session corp"), None);
        assert_eq!(config_profile_name("services my-services"), None);
        assert_eq!(config_profile_name("plugins"), None);
        assert_eq!(config_profile_name("profile dev"), Some("dev"));
        assert_eq!(config_profile_name("default"), Some("default"));
    }

    #[test]
    fn deletes_only_matching_cache_files() {
        let dir =
            std::env::temp_dir().join(format!("ssm-manager-logout-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();

        let matching = dir.join("session.json");
        let foreign = dir.join("other.json");
        let junk = dir.join("registration.txt");
        fs::write(
            &matching,
            r#"{"startUrl":"https://corp.awsapps.com/start"}"#,
        )
        .unwrap();
        fs::write(
            &foreign,
            r#"{"startUrl":"https://elsewhere.awsapps.com/start"}"#,
        )
        .unwrap();
        fs::write(&junk, "{}").unwrap();

        let deleted = delete_cached_files(dir.clone(), |value| {
            value.get("startUrl").and_then(Value::as_str) == Some("https://corp.awsapps.com/start")
        });

        assert_eq!(deleted, 1);
        assert!(!matching.exists());
        assert!(foreign.exists());
        assert!(junk.exists());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn classifies_profiles() {
        let files = ConfigFiles {
            config: parse_ini(
                "[profile sso]\nsso_session = corp\nsso_account_id = 123456789012\nsso_role_name = Admin\n[sso-session corp]\nsso_start_url = https://x/start\n[profile role]\nrole_arn = arn:aws:iam::1:role/x\nsource_profile = default\n[profile empty]\nregion = us-east-1\n",
            ),
            credentials: parse_ini(
                "[default]\naws_access_key_id = AKIA\naws_secret_access_key = secret\n",
            ),
        };
        let profiles = build_profiles(&files);
        let kind = |name: &str| profiles.iter().find(|p| p.name == name).unwrap().kind;

        assert_eq!(kind("default"), ProfileKind::Static);
        assert_eq!(kind("sso"), ProfileKind::SsoSession);
        assert_eq!(kind("role"), ProfileKind::AssumeRole);
        assert_eq!(kind("empty"), ProfileKind::Incomplete);
        assert_eq!(profiles[0].name, "default");
        let sso = profiles.iter().find(|p| p.name == "sso").unwrap();
        assert_eq!(sso.sso_start_url.as_deref(), Some("https://x/start"));
        assert_eq!(sso.sso_account_id.as_deref(), Some("123456789012"));
        assert_eq!(sso.sso_role_name.as_deref(), Some("Admin"));
    }

    #[test]
    fn classifies_login_profiles() {
        let files = ConfigFiles {
            config: parse_ini(
                "[default]\nregion = ap-northeast-1\nlogin_session = arn:aws:iam::1:user/me\n",
            ),
            credentials: Sections::new(),
        };
        let profiles = build_profiles(&files);
        assert_eq!(profiles[0].kind, ProfileKind::Login);
        assert_eq!(
            profiles[0].login_session.as_deref(),
            Some("arn:aws:iam::1:user/me")
        );
    }

    #[test]
    fn arn_account_takes_the_fifth_field() {
        assert_eq!(
            arn_account("arn:aws:iam::123456789012:user/me"),
            Some("123456789012")
        );
        assert_eq!(
            arn_account("arn:aws:sts::123456789012:assumed-role/x/y"),
            Some("123456789012")
        );
        assert_eq!(arn_account("not-an-arn"), None);
        assert_eq!(arn_account("arn:aws:iam:::user/me"), None);
    }

    #[test]
    fn derives_account_id_from_sso_or_arn() {
        let files = ConfigFiles {
            config: parse_ini(
                "[default]\nlogin_session = arn:aws:iam::555555555555:user/me\n\
                 [profile sso]\nsso_session = corp\nsso_account_id = 123456789012\n\
                 [sso-session corp]\nsso_start_url = https://x/start\n\
                 [profile role]\nrole_arn = arn:aws:iam::999999999999:role/Admin\nsource_profile = default\n",
            ),
            credentials: Sections::new(),
        };
        let profiles = build_profiles(&files);
        let account = |name: &str| {
            profiles
                .iter()
                .find(|profile| profile.name == name)
                .unwrap()
                .account_id
                .clone()
        };

        assert_eq!(account("default").as_deref(), Some("555555555555"));
        assert_eq!(account("sso").as_deref(), Some("123456789012"));
        assert_eq!(account("role").as_deref(), Some("999999999999"));
    }

    #[test]
    fn sign_in_steps_follow_the_profile_kind() {
        let files = ConfigFiles {
            config: parse_ini(
                "[default]\nlogin_session = arn:aws:iam::555555555555:user/me\n\
                 [profile sso]\nsso_session = corp\nsso_account_id = 123456789012\n\
                 [sso-session corp]\nsso_start_url = https://x/start\n\
                 [profile role]\nrole_arn = arn:aws:iam::999999999999:role/Admin\nsource_profile = default\n\
                 [profile empty]\nregion = us-east-1\n",
            ),
            credentials: Sections::new(),
        };
        let profiles = build_profiles(&files);
        let steps = |name: &str| {
            sign_in_steps(
                profiles
                    .iter()
                    .find(|profile| profile.name == name)
                    .unwrap(),
            )
        };

        // `aws login` leads with the CLI, then the browser round trip.
        assert!(steps("default")[0].contains("aws --version"));
        assert!(steps("default")[1].contains("aws login --profile default"));

        // A resolvable start URL means the SSO block already exists, so there
        // is no `aws configure sso` step — only login and refresh.
        let sso = steps("sso");
        assert_eq!(sso.len(), 2);
        assert!(sso[0].contains("aws sso login"));

        // An assume-role profile is told which link in the chain is broken.
        assert!(steps("role")[0].contains("source_profile = default"));

        // An incomplete profile is offered both routes.
        let empty = steps("empty");
        assert!(empty[0].contains("aws configure --profile empty"));
        assert!(empty[0].contains("aws configure sso --profile empty"));
    }

    #[test]
    fn launch_command_matches_the_kind_and_refuses_unsafe_names() {
        let files = ConfigFiles {
            config: parse_ini(
                "[default]\nlogin_session = arn:aws:iam::555555555555:user/me\n\
                 [profile sso]\nsso_session = corp\n\
                 [sso-session corp]\nsso_start_url = https://x/start\n\
                 [profile role]\nrole_arn = arn:aws:iam::999999999999:role/Admin\nsource_profile = default\n\
                 [profile empty]\nregion = us-east-1\n\
                 [profile bad name]\nregion = us-east-1\n",
            ),
            credentials: Sections::new(),
        };
        let profiles = build_profiles(&files);
        let command = |name: &str| {
            launch_command(
                profiles
                    .iter()
                    .find(|profile| profile.name == name)
                    .unwrap(),
            )
        };

        assert_eq!(
            command("default").as_deref(),
            Some("aws login --profile default")
        );
        // A resolvable session name is preferred over the profile name.
        assert_eq!(
            command("sso").as_deref(),
            Some("aws sso login --sso-session corp")
        );
        assert_eq!(
            command("empty").as_deref(),
            Some("aws configure --profile empty")
        );
        // A broken chain is fixed in the config file, not from a prompt.
        assert_eq!(command("role"), None);
        // A name we would have to interpolate into a shell string.
        assert_eq!(command("bad name"), None);
    }

    #[test]
    fn decodes_jwt_payload() {
        // {"session_arn":"arn:aws:iam::1:user/me","exp":1795571553}
        let token =
            "header.eyJzZXNzaW9uX2FybiI6ImFybjphd3M6aWFtOjoxOnVzZXIvbWUiLCJleHAiOjE3OTU1NzE1NTN9";
        let claims = jwt_claims(token).expect("claims");
        assert_eq!(
            claims.get("session_arn").and_then(Value::as_str),
            Some("arn:aws:iam::1:user/me")
        );
        assert_eq!(
            claims.get("exp").and_then(Value::as_i64),
            Some(1_795_571_553)
        );
        assert_eq!(jwt_claims("not-a-jwt"), None);
    }

    #[test]
    fn formats_dates() {
        assert_eq!(now_iso().len(), 20);
        assert_eq!(civil_from_days(0), (1970, 1, 1));
        assert_eq!(civil_from_days(20_000), (2024, 10, 4));
    }
}
