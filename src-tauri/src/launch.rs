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
