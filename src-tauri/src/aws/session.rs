//! Starts and terminates SSM sessions, and locates the Session Manager plugin.
//!
//! We call `StartSession` ourselves and then hand the response to
//! `session-manager-plugin`, which is exactly what the AWS CLI does
//! (`awscli/customizations/sessionmanager.py`). The plugin never calls
//! `StartSession`; it only uses `ResumeSession` and `TerminateSession`.

use std::env;
use std::path::PathBuf;

use serde::Serialize;

use aws_sdk_ssm::types::{SessionFilter, SessionFilterKey, SessionStatus};

use super::client;
use super::profiles::shell_safe;

const PLUGIN_EXE: &str = "session-manager-plugin";
const PLUGIN_EXE_WINDOWS: &str = "session-manager-plugin.exe";

/// Where the plugin is installed when the user did not put it on `PATH`.
fn fixed_install_locations(is_windows: bool) -> &'static [&'static str] {
    if is_windows {
        &[r"C:\Program Files\Amazon\SessionManagerPlugin\bin\session-manager-plugin.exe"]
    } else {
        &["/usr/local/sessionmanagerplugin/bin/session-manager-plugin"]
    }
}

/// Every place worth looking for the plugin, in order.
///
/// Split out as a pure function because a GUI-launched app does not inherit the
/// user's shell `PATH`, so `$PATH` alone is not enough and the ordering is
/// worth pinning down with a test.
pub fn candidate_paths(path_var: Option<&str>, is_windows: bool) -> Vec<PathBuf> {
    let exe = if is_windows {
        PLUGIN_EXE_WINDOWS
    } else {
        PLUGIN_EXE
    };

    let mut candidates: Vec<PathBuf> = path_var
        .into_iter()
        .flat_map(|path| path.split(if is_windows { ';' } else { ':' }))
        .filter(|dir| !dir.is_empty())
        .map(|dir| PathBuf::from(dir).join(exe))
        .collect();

    candidates.extend(
        fixed_install_locations(is_windows)
            .iter()
            .map(PathBuf::from),
    );

    candidates
}

/// First existing `session-manager-plugin` on this machine.
pub fn find_plugin() -> Option<PathBuf> {
    let path = env::var("PATH").ok();
    candidate_paths(path.as_deref(), cfg!(windows))
        .into_iter()
        .find(|candidate| candidate.is_file())
}

/// Shown when the plugin is absent; without it no session can be opened.
pub fn plugin_missing_message() -> String {
    "The Session Manager plugin is not installed, so sessions cannot be opened. \
     Install it from https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html \
     and restart the app."
        .to_string()
}

/// The StartSession response the plugin reads back off argv[1].
#[derive(Serialize)]
struct StartSessionResponse<'a> {
    #[serde(rename = "SessionId")]
    session_id: &'a str,
    #[serde(rename = "StreamUrl")]
    stream_url: &'a str,
    #[serde(rename = "TokenValue")]
    token_value: &'a str,
}

#[derive(Debug, Clone)]
pub struct Started {
    pub session_id: String,
    pub stream_url: String,
    pub token_value: String,
    pub endpoint: String,
}

/// A server-side SSM session, kept so the PTY layer knows what to terminate
/// when the process ends. A command spawned for its own sake — a sign-in — has
/// no session and is therefore absent.
#[derive(Debug, Clone)]
pub struct ServerSession {
    pub profile: String,
    pub region: String,
    pub id: String,
}

pub fn response_json(started: &Started) -> String {
    serde_json::to_string(&StartSessionResponse {
        session_id: &started.session_id,
        stream_url: &started.stream_url,
        token_value: &started.token_value,
    })
    .expect("serialising a plain struct cannot fail")
}

/// The StartSession request the plugin reads back off argv[5].
///
/// The plugin does a bare `startSessionRequest["Target"].(string)` and panics
/// without it, so this is deliberately a helper rather than an inline literal.
pub fn request_json(target: &str) -> String {
    serde_json::json!({ "Target": target }).to_string()
}

/// The exact arguments `session-manager-plugin` expects *after* its own program
/// name — six of them, giving the seven `os.Args` `session.go` documents:
///
/// ```text
/// session-manager-plugin <response> <region> StartSession <profile> <request> <endpoint>
/// ```
pub fn plugin_args(
    response: &str,
    region: &str,
    profile: &str,
    request: &str,
    endpoint: &str,
) -> Vec<String> {
    vec![
        response.to_string(),
        region.to_string(),
        "StartSession".to_string(),
        profile.to_string(),
        request.to_string(),
        endpoint.to_string(),
    ]
}

pub fn endpoint_url(region: &str) -> String {
    format!("https://ssm.{region}.amazonaws.com")
}

/// The `aws ssm start-session` command for a terminal the user opens
/// themselves, as opposed to the PTY we spawn for them.
///
/// Guarded by `shell_safe` on every input: this string ends up inside `sh -c`,
/// `cmd /K` or an AppleScript literal rather than being passed as separate
/// arguments, so a metacharacter here would be interpreted by a shell.
pub fn connect_command(profile: &str, region: &str, target: &str) -> Result<String, String> {
    for (label, value) in [("profile", profile), ("region", region), ("target", target)] {
        if !shell_safe(value) {
            return Err(format!(
                "{label} '{value}' contains characters that are not safe to put in a shell command"
            ));
        }
    }

    Ok(format!(
        "aws ssm start-session --target {target} --profile {profile} --region {region}"
    ))
}

/// Calls `StartSession` for `target` and returns everything the plugin needs.
pub async fn start(profile: &str, region: &str, target: &str) -> Result<Started, String> {
    let config = client::load(profile, region).await;
    let ssm = aws_sdk_ssm::Client::new(&config);

    let out = ssm
        .start_session()
        .target(target)
        .send()
        .await
        .map_err(|err| client::explain(profile, &err))?;

    Ok(Started {
        session_id: out.session_id().unwrap_or_default().to_string(),
        stream_url: out.stream_url().unwrap_or_default().to_string(),
        token_value: out.token_value().unwrap_or_default().to_string(),
        endpoint: endpoint_url(region),
    })
}

/// The server-side status of one session, for the connection monitor.
///
/// `Ok(None)` means AWS no longer lists the session at all — it is gone, not
/// merely disconnected. Permission refusals come back as
/// [`client::ProbeFailure::Service`] so the caller can fall back to a probe
/// its policy allows.
pub async fn describe_status(
    profile: &str,
    region: &str,
    session_id: &str,
) -> Result<Option<SessionStatus>, client::ProbeFailure> {
    let config = client::load(profile, region).await;
    let ssm = aws_sdk_ssm::Client::new(&config);

    let filter = SessionFilter::builder()
        .key(SessionFilterKey::SessionId)
        .value(session_id)
        .build()
        // Both required fields are set above, so this cannot fail.
        .expect("session filter with its key and value");

    let out = ssm
        .describe_sessions()
        .set_filters(Some(vec![filter]))
        .send()
        .await
        .map_err(|err| client::classify_error(profile, &err))?;

    Ok(out
        .sessions()
        .first()
        .and_then(|found| found.status().cloned()))
}

/// Ends a session server-side.
///
/// Called on every teardown: AWS recommends it explicitly, and an unterminated
/// session stays listed as Active for 30 days with its processes still running.
/// The call is safe to repeat.
pub async fn terminate(profile: &str, region: &str, session_id: &str) -> Result<(), String> {
    let config = client::load(profile, region).await;
    let ssm = aws_sdk_ssm::Client::new(&config);

    ssm.terminate_session()
        .session_id(session_id)
        .send()
        .await
        .map(|_| ())
        .map_err(|err| client::explain(profile, &err))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plugin_args_match_the_documented_contract() {
        let args = plugin_args(
            r#"{"SessionId":"s-1"}"#,
            "eu-west-1",
            "dev",
            r#"{"Target":"i-abc"}"#,
            "https://ssm.eu-west-1.amazonaws.com",
        );

        assert_eq!(
            args,
            vec![
                r#"{"SessionId":"s-1"}"#,
                "eu-west-1",
                "StartSession",
                "dev",
                r#"{"Target":"i-abc"}"#,
                "https://ssm.eu-west-1.amazonaws.com",
            ]
        );
    }

    #[test]
    fn request_json_always_carries_the_target() {
        // The plugin panics on a missing Target, so never build this inline.
        assert_eq!(
            request_json("i-02573cafcfEXAMPLE"),
            r#"{"Target":"i-02573cafcfEXAMPLE"}"#
        );
    }

    #[test]
    fn response_json_round_trips_the_session() {
        let started = Started {
            session_id: "s-1".into(),
            stream_url: "wss://example".into(),
            token_value: "tok".into(),
            endpoint: "https://ssm.us-east-1.amazonaws.com".into(),
        };

        let value: serde_json::Value = serde_json::from_str(&response_json(&started)).unwrap();
        assert_eq!(value["SessionId"], "s-1");
        assert_eq!(value["StreamUrl"], "wss://example");
        assert_eq!(value["TokenValue"], "tok");
    }

    #[test]
    fn scans_path_before_fixed_locations() {
        let candidates = candidate_paths(Some("/opt/bin:/usr/bin"), false);

        assert_eq!(
            candidates[0],
            PathBuf::from("/opt/bin/session-manager-plugin")
        );
        assert_eq!(
            candidates[1],
            PathBuf::from("/usr/bin/session-manager-plugin")
        );
        assert_eq!(
            candidates[2],
            PathBuf::from("/usr/local/sessionmanagerplugin/bin/session-manager-plugin")
        );
    }

    #[test]
    fn empty_path_entries_are_skipped() {
        // "::/usr/bin:" yields one usable dir plus the fixed location.
        let candidates = candidate_paths(Some("::/usr/bin:"), false);
        assert_eq!(candidates.len(), 2);
        assert_eq!(
            candidates[0],
            PathBuf::from("/usr/bin/session-manager-plugin")
        );
    }

    #[test]
    fn windows_candidates_use_the_exe_suffix() {
        let candidates = candidate_paths(Some("C:/tools"), true);

        assert_eq!(
            candidates[0],
            PathBuf::from("C:/tools/session-manager-plugin.exe")
        );
        assert!(
            fixed_install_locations(true)
                .iter()
                .all(|path| path.ends_with("session-manager-plugin.exe"))
        );
    }

    #[test]
    fn endpoint_is_regional() {
        assert_eq!(
            endpoint_url("ap-southeast-3"),
            "https://ssm.ap-southeast-3.amazonaws.com"
        );
    }

    #[test]
    fn connect_command_is_formatted_and_shell_safe() {
        assert_eq!(
            connect_command("default", "ap-northeast-1", "i-02573cafcfEXAMPLE").unwrap(),
            "aws ssm start-session --target i-02573cafcfEXAMPLE \
             --profile default --region ap-northeast-1"
        );

        // Every input is interpolated into a shell string, so each is checked
        // and the error names which one failed.
        let err = connect_command("bad name", "us-east-1", "i-abc").unwrap_err();
        assert!(err.contains("profile"), "{err}");
        assert!(err.contains("bad name"), "{err}");

        let err = connect_command("default", "us east 1", "i-abc").unwrap_err();
        assert!(err.contains("region"), "{err}");

        let err = connect_command("default", "us-east-1", "i-abc; rm -rf /").unwrap_err();
        assert!(err.contains("target"), "{err}");
    }
}
