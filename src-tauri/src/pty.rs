//! Runs a child process inside a PTY and streams its output to the UI.
//!
//! Two things use it: `session-manager-plugin`, which opens an SSM session, and
//! one-off commands such as `aws login`.
//!
//! A PTY is not optional for the plugin: without a real TTY it falls back to a
//! fixed 300x100 terminal on Unix and gets no keyboard input at all on Windows
//! (it opens `CONIN$`).

use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};

use portable_pty::{CommandBuilder, MasterPty, PtySize, native_pty_system};
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::aws::monitor;
use crate::aws::session::{self, ServerSession};

/// Emitted when the child exits on its own — the user typed `exit`, the remote
/// shell died, or the command finished. The frontend reacts by calling
/// `pty_kill`, which is the single cleanup path for every way a process ends.
pub const ENDED_EVENT: &str = "ssm-session-ended";

const READ_BUFFER: usize = 4096;

struct Live {
    /// The server-side SSM session to tear down on kill. `None` for a process
    /// spawned for its own sake, such as a sign-in — there is no session.
    server_session: Option<ServerSession>,
    writer: Mutex<Box<dyn Write + Send>>,
    master: Mutex<Box<dyn MasterPty + Send>>,
    child: Mutex<Box<dyn portable_pty::Child + Send + Sync>>,
}

#[derive(Default)]
pub struct PtyRegistry {
    sessions: Mutex<HashMap<String, Live>>,
    next_id: AtomicU64,
}

impl PtyRegistry {
    fn allocate_id(&self) -> String {
        format!("pty-{}", self.next_id.fetch_add(1, Ordering::Relaxed))
    }

    fn insert(&self, id: String, live: Live) {
        self.sessions
            .lock()
            .expect("session registry")
            .insert(id, live);
    }

    fn missing(id: &str) -> String {
        format!("no open session '{id}'")
    }

    fn write(&self, id: &str, data: &str) -> Result<(), String> {
        let sessions = self.sessions.lock().expect("session registry");
        let live = sessions.get(id).ok_or_else(|| Self::missing(id))?;
        let mut writer = live.writer.lock().expect("session writer");

        writer
            .write_all(data.as_bytes())
            .map_err(|err| format!("could not write to the session: {err}"))?;
        writer
            .flush()
            .map_err(|err| format!("could not flush the session: {err}"))
    }

    fn resize(&self, id: &str, cols: u16, rows: u16) -> Result<(), String> {
        let sessions = self.sessions.lock().expect("session registry");
        let live = sessions.get(id).ok_or_else(|| Self::missing(id))?;

        live.master
            .lock()
            .expect("session pty")
            .resize(PtySize {
                rows,
                cols,
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|err| format!("could not resize the session: {err}"))
    }

    /// Removes the process so it can be torn down outside the lock.
    fn take(&self, id: &str) -> Option<Live> {
        self.sessions.lock().expect("session registry").remove(id)
    }

    /// Whether a session is still open — how the connection monitor learns
    /// its watch is no longer needed without holding a lock across polls.
    pub(crate) fn contains(&self, id: &str) -> bool {
        self.sessions.lock().expect("session registry").contains_key(id)
    }
}

/// Opens a session on `target` and returns its id.
///
/// Order matters: the plugin is located *before* `StartSession`, so a missing
/// plugin fails without leaving an orphaned session server-side. If anything
/// after `StartSession` fails, the session is terminated on the way out.
#[tauri::command]
pub async fn start_session(
    app: AppHandle,
    registry: State<'_, PtyRegistry>,
    profile: String,
    region: String,
    target: String,
    on_output: Channel<InvokeResponseBody>,
) -> Result<String, String> {
    let plugin = session::find_plugin().ok_or_else(session::plugin_missing_message)?;

    let started = session::start(&profile, &region, &target).await?;

    let args = session::plugin_args(
        &session::response_json(&started),
        &region,
        &profile,
        &session::request_json(&target),
        &started.endpoint,
    );

    match spawn(
        &app,
        &registry,
        Spawn {
            program: plugin,
            args,
            server_session: Some(ServerSession {
                profile: profile.clone(),
                region: region.clone(),
                id: started.session_id.clone(),
            }),
            output: on_output,
        },
    ) {
        Ok(id) => {
            // The plugin can hang after its data channel drops, leaving a
            // shell that looks alive; the watch reports the server's view.
            monitor::watch_session(
                app,
                id.clone(),
                profile,
                region,
                target,
                started.session_id,
            );
            Ok(id)
        }
        Err(err) => {
            let _ = session::terminate(&profile, &region, &started.session_id).await;
            Err(err)
        }
    }
}

/// Runs a profile's sign-in command in a PTY, so the output is visible in the
/// app and the exit can be watched.
///
/// The command comes from configuration rather than the caller, so this cannot
/// be bent into running something arbitrary.
#[tauri::command]
pub async fn run_sign_in(
    app: AppHandle,
    registry: State<'_, PtyRegistry>,
    profile: String,
    on_output: Channel<InvokeResponseBody>,
) -> Result<String, String> {
    let command = crate::aws::profiles::launch_command_for(&profile)
        .ok_or_else(|| format!("profile '{profile}' has no command that could sign it in"))?;

    // `launch_command` only emits shell-safe tokens — no whitespace inside a
    // value — so splitting is exact and needs no shell of our own.
    let mut parts = command.split_whitespace();
    let program = parts
        .next()
        .ok_or_else(|| "the sign-in command was empty".to_string())?;
    let args: Vec<String> = parts.map(str::to_string).collect();

    spawn(
        &app,
        &registry,
        Spawn {
            program: program.into(),
            args,
            server_session: None,
            output: on_output,
        },
    )
}

#[tauri::command]
pub fn pty_write(
    registry: State<'_, PtyRegistry>,
    session_id: String,
    data: String,
) -> Result<(), String> {
    registry.write(&session_id, &data)
}

#[tauri::command]
pub fn pty_resize(
    registry: State<'_, PtyRegistry>,
    session_id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    registry.resize(&session_id, cols, rows)
}

/// The one cleanup path: closes the PTY, stops the child, and terminates any
/// server-side session. Safe to call more than once.
#[tauri::command]
pub async fn pty_kill(app: AppHandle, session_id: String) -> Result<(), String> {
    let registry = app.state::<PtyRegistry>();

    let Some(live) = registry.take(&session_id) else {
        return Ok(());
    };

    // Dropping the writer closes stdin, which is what makes the child wind
    // down; killing it is the backstop for one that ignores that.
    drop(live.writer.into_inner().ok());
    if let Ok(mut child) = live.child.into_inner() {
        let _ = child.kill();
    }
    drop(live.master.into_inner().ok());

    // Best effort: the session may already be gone (idle timeout, `~.`).
    if let Some(server) = live.server_session {
        let _ = session::terminate(&server.profile, &server.region, &server.id).await;
    }

    Ok(())
}

/// Everything `spawn` needs that is not the app or the registry.
struct Spawn {
    program: std::path::PathBuf,
    args: Vec<String>,
    server_session: Option<ServerSession>,
    output: Channel<InvokeResponseBody>,
}

fn spawn(app: &AppHandle, registry: &PtyRegistry, spec: Spawn) -> Result<String, String> {
    let Spawn {
        program,
        args,
        server_session,
        output,
    } = spec;

    let pair = native_pty_system()
        .openpty(PtySize {
            rows: 24,
            cols: 80,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|err| format!("could not open a terminal: {err}"))?;

    let mut command = CommandBuilder::new(program);
    command.env("TERM", "xterm-256color");
    for arg in args {
        command.arg(arg);
    }

    let child = pair
        .slave
        .spawn_command(command)
        .map_err(|err| format!("could not start the process: {err}"))?;

    // The reader only sees EOF once the slave side is closed, so drop ours.
    drop(pair.slave);

    let writer = pair
        .master
        .take_writer()
        .map_err(|err| format!("could not open session input: {err}"))?;
    let mut reader = pair
        .master
        .try_clone_reader()
        .map_err(|err| format!("could not open session output: {err}"))?;

    let id = registry.allocate_id();
    let ended_id = id.clone();
    let ended_app = app.clone();

    std::thread::Builder::new()
        .name("pty-reader".into())
        .spawn(move || {
            let mut buffer = [0u8; READ_BUFFER];
            loop {
                match reader.read(&mut buffer) {
                    Ok(0) => break,
                    Ok(read) => {
                        if output
                            .send(InvokeResponseBody::Raw(buffer[..read].to_vec()))
                            .is_err()
                        {
                            break;
                        }
                    }
                    Err(_) => break,
                }
            }
            // Tell the UI the process is over so it can run the cleanup path.
            let _ = ended_app.emit(ENDED_EVENT, ended_id);
        })
        .map_err(|err| format!("could not start the session reader: {err}"))?;

    registry.insert(
        id.clone(),
        Live {
            server_session,
            writer: Mutex::new(writer),
            master: Mutex::new(pair.master),
            child: Mutex::new(child),
        },
    );

    Ok(id)
}
