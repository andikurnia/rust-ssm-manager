//! Opens the operating system's default terminal with a command already typed
//! in, so the user never has to copy it out of the app.

use std::process::Command;

/// Runs `command` in the platform's default terminal.
///
/// The caller builds `command` itself (see `profiles::launch_command`), which
/// refuses profile names containing shell metacharacters — nothing in here
/// interpolates untrusted text into a shell string except where the platform
/// gives us no choice.
pub fn open_default_terminal(command: &str) -> Result<(), String> {
    spawn(command)
}

/// Opens `url` in the system browser, but only the AWS pages this app hands
/// out, so a fat-fingered or hostile argument can never steer the opener to a
/// different scheme or host. The platform launcher receives the URL as one
/// argument, never as shell text.
pub fn open_url(url: &str) -> Result<(), String> {
    if !is_allowed_url(url) {
        return Err(format!(
            "Refusing to open a link outside the AWS documentation: {url}"
        ));
    }

    spawn_browser(url)
}

/// Longest URL this app has any reason to open; every entry in `ALLOWED` is
/// far shorter.
const MAX_URL: usize = 2048;

/// Exact hosts the install links live on; every URL the frontend can ask for
/// comes from the same table in `LoginPage`.
fn is_allowed_url(url: &str) -> bool {
    const ALLOWED: &[&str] = &[
        "docs.aws.amazon.com",
        "awscli.amazonaws.com",
        "s3.amazonaws.com",
    ];

    // Only characters RFC 3986 allows unencoded. Quotes, backslashes, pipes,
    // carets, and control characters have no business in these links and can
    // change how a platform opener reads its argument, even without a shell.
    // `&` stays: it is ordinary query data now that no `cmd` parses the URL.
    if url.len() > MAX_URL || !url.chars().all(is_plain_url_char) {
        return false;
    }

    let Some(rest) = url.strip_prefix("https://") else {
        return false;
    };
    let host = rest.split(['/', '?', '#']).next().unwrap_or("");

    ALLOWED.contains(&host)
}

/// RFC 3986's unreserved and reserved characters, plus `%` for escapes.
fn is_plain_url_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || "-._~:/?#[]@!$&'()*+,;=%".contains(c)
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn spawn_browser(url: &str) -> Result<(), String> {
    Command::new("xdg-open")
        .arg(url)
        .spawn()
        .map_err(|err| format!("could not open a browser: {err}"))?;

    Ok(())
}

#[cfg(target_os = "macos")]
fn spawn_browser(url: &str) -> Result<(), String> {
    Command::new("open")
        .arg(url)
        .spawn()
        .map_err(|err| format!("could not open a browser: {err}"))?;

    Ok(())
}

#[cfg(target_os = "windows")]
fn spawn_browser(url: &str) -> Result<(), String> {
    use std::os::windows::process::CommandExt;

    // `rundll32` hands the URL to ShellExecute as a single argument. `cmd /C
    // start` would parse the URL as shell text, so a `&` in a query could
    // start a second command.
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    Command::new("rundll32.exe")
        .args(["url.dll,FileProtocolHandler", url])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|err| format!("could not open a browser: {err}"))?;

    Ok(())
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn spawn(command: &str) -> Result<(), String> {
    // Keep a shell alive after the command exits so its output stays readable.
    let script = format!("{command}; exec sh");

    // `-e` / `--` take the program and its arguments as separate words, which
    // is how these all behave. Terminals that want one pre-joined string
    // (xfce4-terminal) are deliberately left out rather than guessed at.
    const CANDIDATES: &[(&str, &[&str])] = &[
        ("x-terminal-emulator", &["-e"]),
        ("gnome-terminal", &["--"]),
        ("konsole", &["-e"]),
        ("alacritty", &["-e"]),
        ("xterm", &["-e"]),
    ];

    let mut tried = Vec::new();

    for (program, prefix) in CANDIDATES {
        let mut request = Command::new(program);
        request.args(*prefix).args(["sh", "-c", &script]);

        match request.spawn() {
            Ok(_) => return Ok(()),
            Err(err) => tried.push(format!("{program} ({err})")),
        }
    }

    Err(format!(
        "Could not find a terminal emulator. Tried: {}.",
        tried.join(", ")
    ))
}

#[cfg(target_os = "macos")]
fn spawn(command: &str) -> Result<(), String> {
    // The command becomes an AppleScript string literal, so escape it.
    let escaped = command.replace('\\', "\\\\").replace('"', "\\\"");
    let script =
        format!("tell application \"Terminal\"\n\tactivate\n\tdo script \"{escaped}\"\nend tell");

    Command::new("osascript")
        .args(["-e", &script])
        .spawn()
        .map_err(|err| format!("could not open Terminal.app: {err}"))?;

    Ok(())
}

#[cfg(target_os = "windows")]
fn spawn(command: &str) -> Result<(), String> {
    use std::os::windows::process::CommandExt;

    // A GUI parent has no console to inherit, so the child would otherwise
    // start invisible. `/K` keeps the window open afterwards.
    const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;

    let mut request = Command::new("cmd");
    request
        .args(["/K", command])
        .creation_flags(CREATE_NEW_CONSOLE);

    request
        .spawn()
        .map_err(|err| format!("could not open a command prompt: {err}"))?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{MAX_URL, is_allowed_url};

    #[test]
    fn allows_only_the_aws_install_hosts() {
        assert!(is_allowed_url(
            "https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html"
        ));
        assert!(is_allowed_url(
            "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip"
        ));
        assert!(is_allowed_url(
            "https://s3.amazonaws.com/session-manager-plugin/downloads/latest/Linux_64bit/session-manager-plugin.rpm"
        ));
    }

    #[test]
    fn refuses_other_schemes_and_hosts() {
        assert!(!is_allowed_url("http://docs.aws.amazon.com/x"));
        assert!(!is_allowed_url("https://evil.example.com/docs"));
        assert!(!is_allowed_url("https://docs.aws.amazon.com.evil.com/docs"));
        assert!(!is_allowed_url("file:///etc/passwd"));
        assert!(!is_allowed_url("javascript:alert(1)"));
        assert!(!is_allowed_url(""));
    }

    #[test]
    fn refuses_urls_that_are_not_a_plain_https_argument() {
        assert!(!is_allowed_url("https://docs.aws.amazon.com/a b"));
        assert!(!is_allowed_url("https://docs.aws.amazon.com/\n"));
        assert!(!is_allowed_url(
            "https://docs.aws.amazon.com\\@evil.example/"
        ));
        assert!(!is_allowed_url("https://docs.aws.amazon.com/a\"b"));
        assert!(!is_allowed_url("https://docs.aws.amazon.com/a|b"));
        assert!(!is_allowed_url("https://docs.aws.amazon.com/a^b"));
        assert!(!is_allowed_url("https://docs.aws.amazon.com/a`b"));

        let long = format!("https://docs.aws.amazon.com/{}", "a".repeat(MAX_URL));
        assert!(!is_allowed_url(&long));
    }

    #[test]
    fn keeps_url_data_safe_to_hand_over_without_a_shell() {
        // The Windows launcher no longer goes through `cmd`, so an ampersand
        // is a query separator rather than a second command. The host check
        // still decides whether the link is ours.
        assert!(is_allowed_url("https://docs.aws.amazon.com/x?y=1&z=2"));
        assert!(is_allowed_url(
            "https://s3.amazonaws.com/session-manager-plugin/downloads/mac/1.2.0.0/SessionManagerPlugin.zip"
        ));
    }
}
