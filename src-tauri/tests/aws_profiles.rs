//! End-to-end tests for the configuration layer.
//!
//! These drive the same functions the Tauri commands call, but point `Paths`
//! at a throwaway directory, so nothing here reads or writes the real `~/.aws`
//! — and every readiness branch (login tokens, SSO caches, role chains) can be
//! exercised deterministically.

use std::fs;
use std::path::{Path, PathBuf};

use ssm_manager_lib::aws::i18n::Lang;
use ssm_manager_lib::aws::profiles::{
    Paths, check_at, env_info_at, launch_command_for_at, list_at, logout_at,
};

/// Base64url JWT payloads: `{"session_arn":"…","exp":…}`.
/// A far-future `exp` keeps the "valid" cases stable; `exp:1` is always past.
const LOGIN_ME_VALID: &str =
    "eyJzZXNzaW9uX2FybiI6ImFybjphd3M6aWFtOjoxMjM0NTY3ODkwMTI6dXNlci9tZSIsImV4cCI6NDEwMjQ0NDgwMH0";
const LOGIN_ME_EXPIRED: &str =
    "eyJzZXNzaW9uX2FybiI6ImFybjphd3M6aWFtOjoxMjM0NTY3ODkwMTI6dXNlci9tZSIsImV4cCI6MX0";
const LOGIN_OTHER: &str =
    "eyJzZXNzaW9uX2FybiI6ImFybjphd3M6aWFtOjo5OTk5OTk5OTk5OTk6dXNlci94IiwiZXhwIjo0MTAyNDQ0ODAwfQ";

const FUTURE: &str = "2100-01-01T00:00:00Z";
const PAST: &str = "2020-01-01T00:00:00Z";

/// A self-cleaning temporary AWS home. Unique per test via a counter, since
/// tests in one binary run concurrently and `process::id()` alone collides.
struct Sandbox {
    root: PathBuf,
    paths: Paths,
}

impl Sandbox {
    fn new(label: &str) -> Self {
        use std::sync::atomic::{AtomicU64, Ordering};
        static SEQ: AtomicU64 = AtomicU64::new(0);

        let root = std::env::temp_dir().join(format!(
            "ssm-manager-it-{}-{}-{label}",
            std::process::id(),
            SEQ.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();

        let paths = Paths::at(
            root.join("config"),
            root.join("credentials"),
            root.join(".aws"),
        );
        fs::create_dir_all(root.join(".aws").join("sso").join("cache")).unwrap();
        fs::create_dir_all(root.join(".aws").join("login").join("cache")).unwrap();

        Self { root, paths }
    }

    fn write_config(&self, body: &str) {
        fs::write(&self.paths.config, body).unwrap();
    }

    fn write_credentials(&self, body: &str) {
        fs::write(&self.paths.credentials, body).unwrap();
    }

    fn write_sso_token(&self, file: &str, start_url: &str, expires_at: &str) {
        write_json(
            &self.paths.aws_dir.join("sso").join("cache").join(file),
            &format!(r#"{{"startUrl":"{start_url}","expiresAt":"{expires_at}"}}"#),
        );
    }

    fn write_login_token(&self, file: &str, payload: &str, refresh: bool) {
        let refresh = if refresh {
            r#","refreshToken":"refresh-me""#
        } else {
            ""
        };
        write_json(
            &self.paths.aws_dir.join("login").join("cache").join(file),
            &format!(r#"{{"idToken":"header.{payload}.signature"{refresh}}}"#),
        );
    }

    fn sso_cache(&self) -> PathBuf {
        self.paths.aws_dir.join("sso").join("cache")
    }

    fn login_cache(&self) -> PathBuf {
        self.paths.aws_dir.join("login").join("cache")
    }

    fn json_files(&self, dir: &Path) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(dir)
            .map(|entries| {
                entries
                    .flatten()
                    .filter(|entry| {
                        entry.path().extension().and_then(|e| e.to_str()) == Some("json")
                    })
                    .map(|entry| entry.file_name().to_string_lossy().into_owned())
                    .collect()
            })
            .unwrap_or_default();
        names.sort();
        names
    }
}

impl Drop for Sandbox {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.root);
    }
}

fn write_json(path: &Path, body: &str) {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    fs::write(path, body).unwrap();
}

#[test]
fn env_info_reports_which_files_exist() {
    let sandbox = Sandbox::new("env");
    sandbox.write_config("[default]\nregion = us-east-1\n");

    let info = env_info_at(&sandbox.paths);
    assert!(info.config_exists);
    assert!(!info.credentials_exists);
    assert!(info.config_path.ends_with("config"));

    sandbox.write_credentials("[default]\naws_access_key_id = AKIA\n");
    assert!(env_info_at(&sandbox.paths).credentials_exists);
}

#[test]
fn lists_every_profile_kind_with_default_first() {
    let sandbox = Sandbox::new("list");
    sandbox.write_config(
        "[profile sso]\n\
         sso_session = corp\nsso_account_id = 123456789012\nsso_role_name = Admin\n\
         [sso-session corp]\n\
         sso_start_url = https://corp.awsapps.com/start\nsso_region = eu-west-1\n\
         [profile role]\n\
         role_arn = arn:aws:iam::999999999999:role/Admin\nsource_profile = default\n\
         [profile empty]\nregion = us-east-1\n",
    );
    sandbox
        .write_credentials("[default]\naws_access_key_id = AKIA\naws_secret_access_key = secret\n");

    let profiles = list_at(&sandbox.paths).unwrap();
    let names: Vec<&str> = profiles.iter().map(|p| p.name.as_str()).collect();

    // `default` sorts first, the rest alphabetically.
    assert_eq!(names, vec!["default", "empty", "role", "sso"]);

    // The referenced SSO session fills in the start URL and region.
    let sso = profiles.iter().find(|p| p.name == "sso").unwrap();
    assert_eq!(
        sso.sso_start_url.as_deref(),
        Some("https://corp.awsapps.com/start")
    );
    assert_eq!(sso.sso_region.as_deref(), Some("eu-west-1"));

    // Account ids come from the SSO block and from the role ARN.
    let role = profiles.iter().find(|p| p.name == "role").unwrap();
    assert_eq!(role.account_id.as_deref(), Some("999999999999"));
}

#[test]
fn static_keys_are_always_ready() {
    let sandbox = Sandbox::new("static");
    sandbox.write_credentials("[dev]\naws_access_key_id = AKIA\naws_secret_access_key = secret\n");

    let check = check_at(&sandbox.paths, "dev", Lang::En).unwrap();
    assert!(check.ready);
    assert_eq!(check.headline, "Static access keys found");
    assert!(check.sign_in_steps.is_empty());
}

#[test]
fn login_profile_readiness_follows_the_cached_token() {
    let sandbox = Sandbox::new("login");
    sandbox.write_config("[default]\nlogin_session = arn:aws:iam::123456789012:user/me\n");

    // No cache at all: not signed in, with a command to fix it.
    let check = check_at(&sandbox.paths, "default", Lang::En).unwrap();
    assert!(!check.ready);
    assert_eq!(check.headline, "Not signed in");
    assert_eq!(
        check.launch_command.as_deref(),
        Some("aws login --profile default")
    );

    // A valid token belongs to this session ARN.
    sandbox.write_login_token("session.json", LOGIN_ME_VALID, true);
    let check = check_at(&sandbox.paths, "default", Lang::En).unwrap();
    assert!(check.ready);
    assert!(check.headline.contains("aws login"));
    assert_eq!(
        check.token_expires_at.as_deref(),
        Some("2100-01-01T00:00:00Z")
    );

    // An expired token with a refresh token stays ready.
    sandbox.write_login_token("session.json", LOGIN_ME_EXPIRED, true);
    let check = check_at(&sandbox.paths, "default", Lang::En).unwrap();
    assert!(check.ready);
    assert!(check.notes.iter().any(|note| note.contains("expired")));
}

#[test]
fn expired_login_token_without_refresh_is_not_ready() {
    let sandbox = Sandbox::new("login-expired");
    sandbox.write_config("[default]\nlogin_session = arn:aws:iam::123456789012:user/me\n");
    sandbox.write_login_token("session.json", LOGIN_ME_EXPIRED, false);

    let check = check_at(&sandbox.paths, "default", Lang::En).unwrap();
    assert!(!check.ready);
    assert_eq!(check.headline, "`aws login` session expired");
    assert!(
        check
            .notes
            .iter()
            .any(|note| note.contains("aws login --profile default"))
    );
}

#[test]
fn login_token_for_another_session_arn_is_ignored() {
    let sandbox = Sandbox::new("login-arn");
    sandbox.write_config("[default]\nlogin_session = arn:aws:iam::123456789012:user/me\n");
    // Same cache, but a token for a different account: not ours.
    sandbox.write_login_token("session.json", LOGIN_OTHER, true);

    let check = check_at(&sandbox.paths, "default", Lang::En).unwrap();
    assert!(!check.ready);
}

#[test]
fn sso_readiness_tracks_token_expiry() {
    let sandbox = Sandbox::new("sso");
    sandbox.write_config(
        "[profile dev]\nsso_session = corp\nsso_account_id = 1\nsso_role_name = Admin\n\
         [sso-session corp]\nsso_start_url = https://corp.awsapps.com/start\nsso_region = eu-west-1\n",
    );

    // Nothing cached.
    let check = check_at(&sandbox.paths, "dev", Lang::En).unwrap();
    assert!(!check.ready);
    assert_eq!(check.headline, "Not logged in");

    // Expired token: the login hint names the session, not the profile.
    sandbox.write_sso_token("token.json", "https://corp.awsapps.com/start", PAST);
    let check = check_at(&sandbox.paths, "dev", Lang::En).unwrap();
    assert!(!check.ready);
    assert_eq!(check.headline, "SSO token expired");
    assert!(
        check
            .notes
            .iter()
            .any(|note| note.contains("aws sso login --sso-session corp")),
        "notes: {:?}",
        check.notes
    );

    // A live token makes it ready.
    sandbox.write_sso_token("token.json", "https://corp.awsapps.com/start", FUTURE);
    let check = check_at(&sandbox.paths, "dev", Lang::En).unwrap();
    assert!(check.ready);
    assert_eq!(check.headline, "SSO token cached");
}

#[test]
fn the_newest_matching_sso_token_wins() {
    let sandbox = Sandbox::new("sso-newest");
    sandbox.write_config("[profile dev]\nsso_start_url = https://corp.awsapps.com/start\n");

    sandbox.write_sso_token("old.json", "https://corp.awsapps.com/start", PAST);
    sandbox.write_sso_token("new.json", "https://corp.awsapps.com/start", FUTURE);
    // A token for a different start URL must not count.
    sandbox.write_sso_token("other.json", "https://elsewhere.awsapps.com/start", FUTURE);

    let check = check_at(&sandbox.paths, "dev", Lang::En).unwrap();
    assert!(check.ready);
    assert_eq!(check.token_expires_at.as_deref(), Some(FUTURE));
}

#[test]
fn assume_role_chains_report_the_broken_link() {
    let sandbox = Sandbox::new("role");
    sandbox.write_config(
        "[profile good]\n\
         role_arn = arn:aws:iam::999999999999:role/Admin\nsource_profile = default\n\
         [profile bad]\n\
         role_arn = arn:aws:iam::999999999999:role/Admin\nsource_profile = ghost\n\
         [profile naked]\n\
         role_arn = arn:aws:iam::999999999999:role/Admin\n",
    );
    sandbox
        .write_credentials("[default]\naws_access_key_id = AKIA\naws_secret_access_key = secret\n");

    let good = check_at(&sandbox.paths, "good", Lang::En).unwrap();
    assert!(good.ready);

    let bad = check_at(&sandbox.paths, "bad", Lang::En).unwrap();
    assert!(!bad.ready);
    assert!(bad.notes.iter().any(|note| note.contains("ghost")));

    let naked = check_at(&sandbox.paths, "naked", Lang::En).unwrap();
    assert!(!naked.ready);
    assert!(
        naked
            .notes
            .iter()
            .any(|note| note.contains("source_profile"))
    );
}

#[test]
fn incomplete_profiles_offer_both_routes() {
    let sandbox = Sandbox::new("incomplete");
    sandbox.write_config("[profile empty]\nregion = us-east-1\n");

    let check = check_at(&sandbox.paths, "empty", Lang::En).unwrap();
    assert!(!check.ready);
    assert_eq!(check.headline, "No credentials configured");
    assert!(check.sign_in_steps[0].contains("aws configure --profile empty"));
    assert!(check.sign_in_steps[0].contains("aws configure sso --profile empty"));
}

#[test]
fn unknown_profile_is_an_error() {
    let sandbox = Sandbox::new("missing");
    sandbox.write_config("[default]\nregion = us-east-1\n");

    let err = check_at(&sandbox.paths, "nope", Lang::En).unwrap_err();
    assert!(err.contains("not found"), "{err}");
    assert!(logout_at(&sandbox.paths, "nope").is_err());
}

#[test]
fn sso_logout_removes_only_the_matching_tokens() {
    let sandbox = Sandbox::new("logout-sso");
    sandbox.write_config("[profile dev]\nsso_start_url = https://corp.awsapps.com/start\n");
    sandbox.write_sso_token("mine.json", "https://corp.awsapps.com/start", FUTURE);
    sandbox.write_sso_token("theirs.json", "https://elsewhere.awsapps.com/start", FUTURE);
    // A client registration has no startUrl and must survive.
    write_json(
        &sandbox.sso_cache().join("registration.json"),
        r#"{"clientId":"abc"}"#,
    );

    let removed = logout_at(&sandbox.paths, "dev").unwrap();
    assert_eq!(removed, 1);

    let left = sandbox.json_files(&sandbox.sso_cache());
    assert_eq!(left, vec!["registration.json", "theirs.json"]);
}

#[test]
fn login_logout_matches_on_session_arn() {
    let sandbox = Sandbox::new("logout-login");
    sandbox.write_config("[default]\nlogin_session = arn:aws:iam::123456789012:user/me\n");
    sandbox.write_login_token("mine.json", LOGIN_ME_VALID, true);
    sandbox.write_login_token("theirs.json", LOGIN_OTHER, true);

    let removed = logout_at(&sandbox.paths, "default").unwrap();
    assert_eq!(removed, 1);
    assert_eq!(
        sandbox.json_files(&sandbox.login_cache()),
        vec!["theirs.json"]
    );
}

#[test]
fn logout_is_a_no_op_without_a_cached_session() {
    let sandbox = Sandbox::new("logout-none");
    sandbox.write_config("[default]\nlogin_session = arn:aws:iam::123456789012:user/me\n");
    sandbox.write_credentials("[keys]\naws_access_key_id = A\naws_secret_access_key = B\n");

    // Nothing cached for this login profile.
    assert_eq!(logout_at(&sandbox.paths, "default").unwrap(), 0);
    // Static keys have no session to end.
    assert_eq!(logout_at(&sandbox.paths, "keys").unwrap(), 0);
}

#[test]
fn launch_commands_are_built_from_configuration() {
    let sandbox = Sandbox::new("launch");
    sandbox.write_config(
        "[profile sso]\nsso_session = corp\n\
         [sso-session corp]\nsso_start_url = https://x/start\n\
         [profile role]\nrole_arn = arn:aws:iam::1:role/x\nsource_profile = sso\n\
         [profile empty]\nregion = us-east-1\n\
         [profile bad name]\nregion = us-east-1\n",
    );

    assert_eq!(
        launch_command_for_at(&sandbox.paths, "sso").as_deref(),
        Some("aws sso login --sso-session corp")
    );
    assert_eq!(
        launch_command_for_at(&sandbox.paths, "empty").as_deref(),
        Some("aws configure --profile empty")
    );
    // A chain is fixed in a file; a name with a space is refused.
    assert_eq!(launch_command_for_at(&sandbox.paths, "role"), None);
    assert_eq!(launch_command_for_at(&sandbox.paths, "bad name"), None);
    assert_eq!(launch_command_for_at(&sandbox.paths, "absent"), None);
}
