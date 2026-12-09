//! Watches a live session's server-side status in the background.
//!
//! The PTY only learns a session died when `session-manager-plugin` exits,
//! and a dropped data channel can leave the plugin hanging with a shell that
//! still looks alive. This thread polls `DescribeSessions` instead and tells
//! the UI when the link changes, so a dead session reads as dead.

use std::time::Duration;

use aws_sdk_ssm::types::SessionStatus;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use super::{client, instances, session};
use crate::pty::PtyRegistry;

/// Emitted when a watched session's link changes. Payload is a
/// [`ConnectionChange`]; the frontend filters by the pty id, exactly as it
/// does for `ssm-session-ended`.
pub const CONNECTION_EVENT: &str = "ssm-connection-status";

/// Poll cadence: fast enough that a dead shell is noticed while the user is
/// still looking at it, slow enough to be a rounding error against SSM's
/// request quota.
const POLL: Duration = Duration::from_secs(10);

/// What one probe proved about the session's link.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Link {
    Ok,
    /// AWS says the session is gone, or no longer lists it.
    Dead,
    /// The request never reached AWS, so nothing can be claimed either way.
    Unreachable,
    /// The credentials were refused.
    Auth,
}

#[derive(Clone, Serialize)]
struct ConnectionChange {
    id: String,
    state: Link,
    #[serde(skip_serializing_if = "Option::is_none")]
    detail: Option<String>,
}

struct Reading {
    link: Link,
    detail: Option<String>,
}

/// Starts watching one session. The thread stops itself once the PTY leaves
/// the registry — `pty_kill` is the single cleanup path, so absence there is
/// the single stop condition.
pub fn watch_session(
    app: AppHandle,
    id: String,
    profile: String,
    region: String,
    target: String,
    session_id: String,
) {
    // A watch that cannot start leaves the session running unmonitored;
    // failing the launch would be worse, and the PTY is already live.
    let _ = std::thread::Builder::new()
        .name("session-monitor".into())
        .spawn(move || {
            // The UI assumes healthy until a probe says otherwise, so the
            // thread starts from the same assumption: emit only on change.
            let mut last = Link::Ok;

            loop {
                std::thread::sleep(POLL);

                if !app.state::<PtyRegistry>().contains(&id) {
                    return;
                }

                // No reading means AWS answered with something that says
                // nothing about this session (throttling, an unrelated
                // refusal); the last state stands.
                let Some(reading) = tauri::async_runtime::block_on(probe(
                    &profile,
                    &region,
                    &target,
                    &session_id,
                )) else {
                    continue;
                };

                if reading.link == last {
                    continue;
                }
                last = reading.link;

                let _ = app.emit(
                    CONNECTION_EVENT,
                    ConnectionChange {
                        id: id.clone(),
                        state: reading.link,
                        detail: reading.detail,
                    },
                );
            }
        });
}

/// One poll of the session's server-side state.
async fn probe(profile: &str, region: &str, target: &str, session_id: &str) -> Option<Reading> {
    match session::describe_status(profile, region, session_id).await {
        Ok(status) => Some(Reading {
            link: classify_session(status),
            detail: None,
        }),
        Err(client::ProbeFailure::Unreachable(detail)) => Some(Reading {
            link: Link::Unreachable,
            detail: Some(detail),
        }),
        Err(client::ProbeFailure::Auth(detail)) => Some(Reading {
            link: Link::Auth,
            detail: Some(detail),
        }),
        // A policy can forbid DescribeSessions while still allowing the
        // list's own API; the node's ping is the best proxy left. Online is
        // the only answer that proves life — anything else, including the
        // target being gone entirely, means the shell cannot be alive.
        Err(client::ProbeFailure::Service { code, .. }) if client::is_permission_code(&code) => {
            match instances::ping_status(profile, region, target).await {
                Ok(Some(ping)) if ping == "Online" => Some(Reading {
                    link: Link::Ok,
                    detail: None,
                }),
                Ok(_) => Some(Reading {
                    link: Link::Dead,
                    detail: None,
                }),
                Err(client::ProbeFailure::Unreachable(detail)) => Some(Reading {
                    link: Link::Unreachable,
                    detail: Some(detail),
                }),
                Err(client::ProbeFailure::Auth(detail)) => Some(Reading {
                    link: Link::Auth,
                    detail: Some(detail),
                }),
                Err(client::ProbeFailure::Service { .. }) => None,
            }
        }
        Err(client::ProbeFailure::Service { .. }) => None,
    }
}

/// `DescribeSessions`' answer about one session. A session AWS no longer
/// lists is dead: termination is final, so absence is not a transient state.
fn classify_session(status: Option<SessionStatus>) -> Link {
    match status {
        None => Link::Dead,
        Some(SessionStatus::Connected | SessionStatus::Connecting) => Link::Ok,
        Some(
            SessionStatus::Disconnected
            | SessionStatus::Failed
            | SessionStatus::Terminated
            | SessionStatus::Terminating,
        ) => Link::Dead,
        // A status this SDK does not recognise is not proof the shell is
        // dead; only the enumerated set is.
        Some(_) => Link::Ok,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_live_session_reads_ok_and_the_rest_dead() {
        assert_eq!(classify_session(Some(SessionStatus::Connected)), Link::Ok);
        assert_eq!(classify_session(Some(SessionStatus::Connecting)), Link::Ok);
        assert_eq!(
            classify_session(Some(SessionStatus::Disconnected)),
            Link::Dead
        );
        assert_eq!(classify_session(Some(SessionStatus::Failed)), Link::Dead);
        assert_eq!(
            classify_session(Some(SessionStatus::Terminated)),
            Link::Dead
        );
        assert_eq!(
            classify_session(Some(SessionStatus::Terminating)),
            Link::Dead
        );
    }

    #[test]
    fn a_session_aws_no_longer_lists_is_dead() {
        assert_eq!(classify_session(None), Link::Dead);
    }

    #[test]
    fn an_unrecognised_status_is_not_proof_of_death() {
        let unknown = SessionStatus::from("SomethingNew");
        assert_eq!(classify_session(Some(unknown)), Link::Ok);
    }

    #[test]
    fn link_serialises_as_the_events_state_word() {
        assert_eq!(serde_json::to_string(&Link::Ok).unwrap(), "\"ok\"");
        assert_eq!(serde_json::to_string(&Link::Dead).unwrap(), "\"dead\"");
        assert_eq!(
            serde_json::to_string(&Link::Unreachable).unwrap(),
            "\"unreachable\""
        );
        assert_eq!(serde_json::to_string(&Link::Auth).unwrap(), "\"auth\"");
    }

    #[test]
    fn a_change_carries_the_pty_id_the_frontend_filters_on() {
        let change = ConnectionChange {
            id: "pty-3".to_string(),
            state: Link::Dead,
            detail: None,
        };

        let value = serde_json::to_value(&change).unwrap();
        assert_eq!(value["id"], "pty-3");
        assert_eq!(value["state"], "dead");
        // Healthy states carry no message, so the field is absent rather
        // than null — the frontend's `detail?` type.
        assert!(value.get("detail").is_none());
    }
}
