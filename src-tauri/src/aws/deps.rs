//! What this machine can already run — the login view's dependency card.

use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;

use super::session;

#[derive(Serialize)]
pub struct Tool {
    pub installed: bool,
    /// Parsed from `--version` where the tool has one; `None` when the tool is
    /// absent or its output is unparsable — "installed" itself only means the
    /// binary was found.
    pub version: Option<String>,
}

#[derive(Serialize)]
pub struct DependencyInfo {
    /// `std::env::consts::OS`, e.g. "linux", "macos", "windows".
    pub os: &'static str,
    /// `std::env::consts::ARCH`, e.g. "x86_64", "aarch64".
    pub arch: &'static str,
    /// Distribution id from `/etc/os-release` ("ubuntu", "amzn", …); `None`
    /// off Linux or when the file is missing.
    pub distro_id: Option<String>,
    /// `ID_LIKE` from the same file ("debian", "rhel fedora", …), which is
    /// what decides deb vs rpm packaging when `ID` alone is ambiguous.
    pub distro_like: Option<String>,
    /// Human label, e.g. "Ubuntu 24.04.1 LTS".
    pub distro_pretty: Option<String>,
    pub aws_cli: Tool,
    pub ssm_plugin: Tool,
}

pub fn info() -> DependencyInfo {
    let aws = find_aws();
    let (distro_id, distro_like, distro_pretty) = linux_distro();

    DependencyInfo {
        os: env::consts::OS,
        arch: env::consts::ARCH,
        distro_id,
        distro_like,
        distro_pretty,
        aws_cli: Tool {
            installed: aws.is_some(),
            version: aws.as_deref().and_then(aws_version),
        },
        // The plugin keeps its own searcher: it also knows the fixed install
        // location a GUI-launched PATH misses. No stable `--version` to parse.
        ssm_plugin: Tool {
            installed: session::find_plugin().is_some(),
            version: None,
        },
    }
}

/// Identity of the running distro: `/etc/os-release` is present on
/// effectively every Linux, and carries both the marketing name to show and
/// the family hints that decide deb vs rpm.
fn linux_distro() -> (Option<String>, Option<String>, Option<String>) {
    if env::consts::OS != "linux" {
        return (None, None, None);
    }
    match fs::read_to_string("/etc/os-release") {
        Ok(text) => parse_os_release(&text),
        Err(_) => (None, None, None),
    }
}

/// Pulls `ID`, `ID_LIKE`, and `PRETTY_NAME` out of an os-release body.
fn parse_os_release(text: &str) -> (Option<String>, Option<String>, Option<String>) {
    let mut id = None;
    let mut id_like = None;
    let mut pretty = None;

    for line in text.lines() {
        let Some((key, value)) = line.split_once('=') else {
            continue;
        };
        let value = value
            .trim()
            .trim_matches(|c| c == '"' || c == '\'')
            .to_string();
        match key.trim() {
            "ID" => id = Some(value),
            "ID_LIKE" => id_like = Some(value),
            "PRETTY_NAME" => pretty = Some(value),
            _ => {}
        }
    }

    (id, id_like, pretty)
}

/// First `aws` executable: `$PATH` first, then the installer defaults — a
/// GUI-launched app does not inherit the shell's `PATH`.
fn find_aws() -> Option<PathBuf> {
    let exe = if cfg!(windows) { "aws.exe" } else { "aws" };
    let sep = if cfg!(windows) { ';' } else { ':' };

    let from_path = env::var("PATH").ok().and_then(|path| {
        path.split(sep)
            .filter(|dir| !dir.is_empty())
            .map(|dir| PathBuf::from(dir).join(exe))
            .find(|candidate| candidate.is_file())
    });
    if from_path.is_some() {
        return from_path;
    }

    let fixed: &[&str] = if cfg!(windows) {
        &[r"C:\Program Files\Amazon\AWSCLIV2\aws.exe"]
    } else if cfg!(target_os = "macos") {
        &["/usr/local/bin/aws", "/opt/homebrew/bin/aws"]
    } else {
        &["/usr/local/bin/aws", "/usr/bin/aws"]
    };

    fixed
        .iter()
        .map(PathBuf::from)
        .find(|candidate| candidate.is_file())
}

/// Runs `<aws> --version` and parses `aws-cli/X.Y.Z` from its output.
///
/// The cap only exists so a broken shim on `PATH` cannot pin the worker
/// thread: real `aws --version` prints and exits immediately, far under the
/// pipe buffer, so the poll loop never starves on output.
fn aws_version(path: &Path) -> Option<String> {
    let mut child = Command::new(path)
        .arg("--version")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .ok()?;

    let deadline = Instant::now() + Duration::from_secs(3);
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) => {
                if Instant::now() >= deadline {
                    let _ = child.kill();
                    let _ = child.wait();
                    return None;
                }
                thread::sleep(Duration::from_millis(50));
            }
            Err(_) => return None,
        }
    }

    let output = child.wait_with_output().ok()?;
    // v2 prints to stdout, v1 to stderr; check both.
    let stdout = String::from_utf8_lossy(&output.stdout);
    parse_aws_version(&stdout).or_else(|| {
        let stderr = String::from_utf8_lossy(&output.stderr);
        parse_aws_version(&stderr)
    })
}

/// Pulls `X.Y.Z` out of an `aws-cli/X.Y.Z Python/3.…` banner.
fn parse_aws_version(text: &str) -> Option<String> {
    text.split_whitespace()
        .find_map(|token| token.strip_prefix("aws-cli/"))
        .filter(|version| !version.is_empty())
        .map(str::to_string)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_aws_cli_banners() {
        assert_eq!(
            parse_aws_version("aws-cli/2.27.40 Python/3.13.7 Linux/6.8 x86_64"),
            Some("2.27.40".to_string())
        );
        // A banner with a leading line still parses from any position.
        assert_eq!(
            parse_aws_version("AWS CLI version 2.15.0\naws-cli/2.15.0 Python/3.11 Linux"),
            Some("2.15.0".to_string())
        );
        assert_eq!(
            parse_aws_version("bash: aws: command not found"),
            None
        );
        assert_eq!(parse_aws_version("aws-cli/ Python/3"), None);
    }

    #[test]
    fn parses_os_release() {
        let (id, id_like, pretty) = parse_os_release(
            "NAME=\"Ubuntu\"\nVERSION=\"24.04.1 LTS (Noble Numbat)\"\nID=ubuntu\nID_LIKE=debian\nPRETTY_NAME=\"Ubuntu 24.04.1 LTS\"\n",
        );
        assert_eq!(id.as_deref(), Some("ubuntu"));
        assert_eq!(id_like.as_deref(), Some("debian"));
        assert_eq!(pretty.as_deref(), Some("Ubuntu 24.04.1 LTS"));

        // Single-quoted values (Fedora-style) and unknown keys are fine.
        let (id, _, pretty) = parse_os_release("ID=amzn\nPRETTY_NAME='Amazon Linux 2023'\n");
        assert_eq!(id.as_deref(), Some("amzn"));
        assert_eq!(pretty.as_deref(), Some("Amazon Linux 2023"));

        let (id, id_like, pretty) = parse_os_release("");
        assert_eq!(id, None);
        assert_eq!(id_like, None);
        assert_eq!(pretty, None);
    }

    #[test]
    fn detects_this_platforms_constants() {
        let info = info();
        assert!(!info.os.is_empty());
        assert!(!info.arch.is_empty());
    }
}
