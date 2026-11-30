//! Runs `session-manager-plugin` inside a PTY and streams its output to the UI.
//!
//! A PTY is not optional here: without a real TTY the plugin falls back to a
//! fixed 300x100 terminal on Unix and gets no keyboard input at all on Windows
//! (it opens `CONIN$`).

use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::Mutex;

use portable_pty::{CommandBuilder, MasterPty, PtySize, native_pty_system};
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::aws::session::{self, Started};

/// Emitted when the plugin exits on its own (the user typed `exit`, the remote
/// shell died). The frontend reacts by calling `pty_kill`, which is the single
/// cleanup path for every way a session can end.
pub const ENDED_EVENT: &str = "ssm-session-ended";

const READ_BUFFER: usize = 4096;

struct Live {
    profile: String,
    region: String,
    writer: Mutex<Box<dyn Write + Send>>,
    master: Mutex<Box<dyn MasterPty + Send>>,
    child: Mutex<Box<dyn portable_pty::Child + Send + Sync>>,
}

#[derive(Default)]
pub struct PtyRegistry {
    sessions: Mutex<HashMap<String, Live>>,
}

impl PtyRegistry {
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

    /// Removes the session so it can be torn down outside the lock.
    fn take(&self, id: &str) -> Option<Live> {
        self.sessions.lock().expect("session registry").remove(id)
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

    match spawn(
        &app,
        &registry,
        Spawn {
            plugin: &plugin,
            started: &started,
            profile: &profile,
            region: &region,
            target: &target,
            output: on_output,
        },
    ) {
        Ok(session_id) => Ok(session_id),
        Err(err) => {
            let _ = session::terminate(&profile, &region, &started.session_id).await;
            Err(err)
        }
    }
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

/// The one cleanup path: closes the PTY, stops the plugin, and terminates the
/// session server-side. Safe to call more than once.
#[tauri::command]
pub async fn pty_kill(app: AppHandle, session_id: String) -> Result<(), String> {
    let registry = app.state::<PtyRegistry>();

    let Some(live) = registry.take(&session_id) else {
        return Ok(());
    };

    // Dropping the writer closes stdin, which is what makes the plugin wind
    // down; killing the child is the backstop for a plugin that ignores it.
    drop(live.writer.into_inner().ok());
    if let Ok(mut child) = live.child.into_inner() {
        let _ = child.kill();
    }
    drop(live.master.into_inner().ok());

    // Best effort: the session may already be gone (idle timeout, `~.`).
    let _ = session::terminate(&live.profile, &live.region, &session_id).await;

    Ok(())
}

/// Everything `spawn` needs that is not the app or the registry.
struct Spawn<'a> {
    plugin: &'a std::path::Path,
    started: &'a Started,
    profile: &'a str,
    region: &'a str,
    target: &'a str,
    output: Channel<InvokeResponseBody>,
}

fn spawn(app: &AppHandle, registry: &PtyRegistry, spec: Spawn<'_>) -> Result<String, String> {
    let Spawn {
        plugin,
        started,
        profile,
        region,
        target,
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

    let mut command = CommandBuilder::new(plugin);
    command.env("TERM", "xterm-256color");
    for arg in session::plugin_args(
        &session::response_json(started),
        region,
        profile,
        &session::request_json(target),
        &started.endpoint,
    ) {
        command.arg(arg);
    }

    let child = pair
        .slave
        .spawn_command(command)
        .map_err(|err| format!("could not start the session plugin: {err}"))?;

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

    let session_id = started.session_id.clone();
    let ended_id = session_id.clone();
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
            // Tell the UI the session is over so it can run the cleanup path.
            let _ = ended_app.emit(ENDED_EVENT, ended_id);
        })
        .map_err(|err| format!("could not start the session reader: {err}"))?;

    registry.insert(
        session_id.clone(),
        Live {
            profile: profile.to_string(),
            region: region.to_string(),
            writer: Mutex::new(writer),
            master: Mutex::new(pair.master),
            child: Mutex::new(child),
        },
    );

    Ok(session_id)
}
