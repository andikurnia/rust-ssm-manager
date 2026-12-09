//! Builds AWS SDK configuration for a named profile.

use std::env;

use aws_sdk_ssm::error::ProvideErrorMetadata;
use aws_smithy_runtime_api::client::result::SdkError;

/// Used when neither the caller, the profile, nor the environment names a region.
pub const FALLBACK_REGION: &str = "us-east-1";

/// Region precedence: explicit choice, profile default, environment, fallback.
///
/// Kept pure so the precedence order is unit-testable; [`region_for`] reads the
/// environment and delegates here.
pub fn resolve_region(
    selected: Option<&str>,
    profile_region: Option<&str>,
    env_region: Option<&str>,
) -> String {
    [selected, profile_region, env_region]
        .into_iter()
        .flatten()
        .map(str::trim)
        .find(|value| !value.is_empty())
        .unwrap_or(FALLBACK_REGION)
        .to_string()
}

/// [`resolve_region`] with `AWS_REGION`/`AWS_DEFAULT_REGION` as the environment
/// fallback.
pub fn region_for(selected: Option<&str>, profile_region: Option<&str>) -> String {
    let env = env::var("AWS_REGION")
        .ok()
        .or_else(|| env::var("AWS_DEFAULT_REGION").ok());
    resolve_region(selected, profile_region, env.as_deref())
}

/// A fresh loader per call: `aws-config` caches profile files for the lifetime
/// of its loader, so reusing one would hide edits made while the app is open.
pub async fn load(profile: &str, region: &str) -> aws_config::SdkConfig {
    aws_config::defaults(aws_config::BehaviorVersion::latest())
        .profile_name(profile)
        .region(aws_config::Region::new(region.to_string()))
        .load()
        .await
}

/// A failed background probe, split the way callers act on it. Every variant
/// carries [`explain`]'s message, so `isAuthError` on the frontend sees the
/// same strings it does from every other command.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ProbeFailure {
    /// The request never reached AWS: offline, DNS, proxy, timeout — or the
    /// credentials could not even be resolved before dispatch, which the
    /// frontend recognises from the message rather than from this state.
    Unreachable(String),
    /// AWS answered and refused the credentials.
    Auth(String),
    /// AWS answered but refused the call; `code` lets a caller pick a
    /// different API its policy is more likely to allow.
    Service { code: String, message: String },
}

/// Turns an SDK error into an actionable message, matching the remediation
/// style already used by the readiness checks.
pub fn explain<E, R>(profile: &str, err: &SdkError<E, R>) -> String
where
    E: ProvideErrorMetadata + std::error::Error + 'static,
    R: std::fmt::Debug + 'static,
{
    let (code, detail) = extract(err);
    explain_parts(profile, &code, &detail)
}

/// The service error code and the human detail behind a failed request.
///
/// Split from [`explain`] so classification works from the same pieces
/// without re-walking the error, and so both cannot drift apart.
fn extract<E, R>(err: &SdkError<E, R>) -> (String, String)
where
    E: ProvideErrorMetadata + std::error::Error + 'static,
    R: std::fmt::Debug + 'static,
{
    match err {
        SdkError::ServiceError(inner) => {
            let service = inner.err();
            let code = service.code().unwrap_or_default().to_string();
            let message = service.message().unwrap_or_default().to_string();
            let detail = match (code.is_empty(), message.is_empty()) {
                (true, true) => String::new(),
                (false, true) => code.clone(),
                (true, false) => message.clone(),
                (false, false) => format!("{code}: {message}"),
            };
            (code, detail)
        }
        // Transport/timeout/construction failures carry the real cause down the
        // `source()` chain — `Display` alone only says "dispatch failure".
        other => (String::new(), source_chain(other)),
    }
}

fn explain_parts(profile: &str, code: &str, detail: &str) -> String {
    if is_auth_code(code) {
        return format!(
            "Credentials for profile '{profile}' are not usable ({detail}). \
             Run `aws sso login --profile {profile}` and try again."
        );
    }
    if is_permission_code(code) {
        return format!("Not permitted ({detail}). Check the IAM policy for profile '{profile}'.");
    }

    match code {
        "TargetNotConnected" => format!(
            "This node is not connected to Session Manager ({detail}). \
             Confirm the SSM Agent is running and the instance has an instance profile."
        ),
        "ProfileNotFound" => format!("AWS profile '{profile}' was not found ({detail})."),
        _ if detail.is_empty() => format!("AWS request failed for profile '{profile}'."),
        _ => format!("{detail} (profile '{profile}')"),
    }
}

/// The codes that mean the credentials stopped working rather than the
/// request being wrong. Shared by [`explain_parts`] and [`classify`] so the
/// two can never disagree about what an error means.
fn is_auth_code(code: &str) -> bool {
    matches!(
        code,
        "ExpiredTokenException"
            | "ExpiredToken"
            | "InvalidClientTokenId"
            | "UnrecognizedClientException"
            | "SignatureDoesNotMatch"
            | "InvalidSignatureException"
    )
}

/// The codes that mean the policy forbids the call — a permission problem,
/// not a connectivity one. Public because the session monitor falls back to
/// a different API when it sees one.
pub fn is_permission_code(code: &str) -> bool {
    matches!(
        code,
        "AccessDeniedException"
            | "AccessDenied"
            | "UnauthorizedOperation"
            | "ForbiddenException"
    )
}

/// Classifies a failed probe from the pieces [`explain`] works from: an empty
/// `code` with `transport` set means the request never reached AWS. Pure so
/// the branching is unit-testable without constructing an `SdkError`.
pub fn classify(profile: &str, code: &str, transport: bool, detail: &str) -> ProbeFailure {
    let message = explain_parts(profile, code, detail);

    if transport {
        ProbeFailure::Unreachable(message)
    } else if is_auth_code(code) {
        ProbeFailure::Auth(message)
    } else {
        ProbeFailure::Service {
            code: code.to_string(),
            message,
        }
    }
}

/// [`classify`] with the extraction already done — what every probe call
/// site needs after a `.map_err`.
pub fn classify_error<E, R>(profile: &str, err: &SdkError<E, R>) -> ProbeFailure
where
    E: ProvideErrorMetadata + std::error::Error + 'static,
    R: std::fmt::Debug + 'static,
{
    let transport = !matches!(err, SdkError::ServiceError(_));
    let (code, detail) = extract(err);
    classify(profile, &code, transport, &detail)
}

/// `Display` plus every nested cause, e.g. `an error occurred while loading
/// credentials: The refresh token has expired`.
///
/// `SdkError` and `ConnectorError` only restate the category ("dispatch
/// failure", "other"); those are dropped so the cause is what the user reads.
fn source_chain(err: &(dyn std::error::Error + 'static)) -> String {
    let mut parts: Vec<String> = Vec::new();
    let mut current = Some(err);

    while let Some(item) = current {
        let text = item.to_string();
        if !text.is_empty() && !parts.contains(&text) {
            parts.push(text);
        }
        current = item.source();
    }

    let cause: Vec<&str> = parts
        .iter()
        .map(String::as_str)
        .filter(|part| !is_category_label(part))
        .collect();

    if cause.is_empty() {
        parts.join(": ")
    } else {
        cause.join(": ")
    }
}

fn is_category_label(text: &str) -> bool {
    matches!(
        text,
        "dispatch failure"
            | "other"
            | "response error"
            | "timeout error"
            | "construction failure"
            | "service error"
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn region_precedence() {
        assert_eq!(
            resolve_region(Some("eu-west-1"), Some("us-east-1"), Some("ap-south-1")),
            "eu-west-1"
        );
        assert_eq!(
            resolve_region(None, Some("us-east-1"), Some("ap-south-1")),
            "us-east-1"
        );
        assert_eq!(resolve_region(None, None, Some("ap-south-1")), "ap-south-1");
        assert_eq!(resolve_region(None, None, None), FALLBACK_REGION);
    }

    #[test]
    fn region_ignores_blank_values() {
        assert_eq!(resolve_region(Some("  "), Some(""), None), FALLBACK_REGION);
        assert_eq!(resolve_region(Some(" us-east-2 "), None, None), "us-east-2");
    }

    #[derive(Debug)]
    struct Cause(&'static str);

    impl std::fmt::Display for Cause {
        fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
            write!(f, "{}", self.0)
        }
    }

    impl std::error::Error for Cause {}

    #[derive(Debug)]
    struct Wrapper(&'static str, Cause);

    impl std::fmt::Display for Wrapper {
        fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
            write!(f, "{}", self.0)
        }
    }

    impl std::error::Error for Wrapper {
        fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
            Some(&self.1)
        }
    }

    #[test]
    fn error_chain_keeps_the_cause_not_the_category() {
        let err = Wrapper("dispatch failure", Cause("connection reset"));
        assert_eq!(source_chain(&err), "connection reset");
    }

    #[test]
    fn error_chain_falls_back_when_everything_is_a_category() {
        let err = Wrapper("dispatch failure", Cause("other"));
        assert_eq!(source_chain(&err), "dispatch failure: other");
    }

    #[test]
    fn classify_separates_outages_from_refusals() {
        // No HTTP response: the network, not AWS, is the problem.
        assert_eq!(
            classify("dev", "", true, "connection refused"),
            ProbeFailure::Unreachable(
                "connection refused (profile 'dev')".to_string()
            )
        );

        // A refusal that is really the credentials gives the remediation
        // sentence `isAuthError` matches on the frontend. `detail` is what
        // `extract` produces for a service error: "code: message".
        assert_eq!(
            classify(
                "dev",
                "ExpiredToken",
                false,
                "ExpiredToken: The provided token has expired"
            ),
            ProbeFailure::Auth(
                "Credentials for profile 'dev' are not usable \
                 (ExpiredToken: The provided token has expired). \
                 Run `aws sso login --profile dev` and try again."
                    .to_string()
            )
        );
    }

    #[test]
    fn classify_keeps_the_code_so_callers_can_fall_back() {
        let failure = classify("dev", "AccessDenied", false, "not allowed");

        let ProbeFailure::Service { code, message } = failure else {
            panic!("expected a service refusal");
        };
        assert_eq!(code, "AccessDenied");
        assert_eq!(
            message,
            "Not permitted (not allowed). Check the IAM policy for profile 'dev'."
        );
    }

    #[test]
    fn permission_codes_are_shared_with_explain() {
        for code in [
            "AccessDeniedException",
            "AccessDenied",
            "UnauthorizedOperation",
            "ForbiddenException",
        ] {
            assert!(is_permission_code(code), "{code} should be a refusal");
            assert!(
                explain_parts("dev", code, "no").starts_with("Not permitted"),
                "{code} should word as a permission problem"
            );
        }
        assert!(!is_permission_code("ThrottlingException"));
        assert!(!is_permission_code(""));
    }

    #[test]
    fn auth_codes_are_shared_with_explain() {
        for code in [
            "ExpiredTokenException",
            "ExpiredToken",
            "InvalidClientTokenId",
            "UnrecognizedClientException",
            "SignatureDoesNotMatch",
            "InvalidSignatureException",
        ] {
            assert!(
                explain_parts("dev", code, "detail").contains("not usable"),
                "{code} should word as unusable credentials"
            );
        }
        assert!(!is_auth_code("AccessDenied"));
        assert!(!is_auth_code(""));
    }
}
