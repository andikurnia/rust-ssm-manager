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

/// Turns an SDK error into an actionable message, matching the remediation
/// style already used by the readiness checks.
pub fn explain<E, R>(profile: &str, err: &SdkError<E, R>) -> String
where
    E: ProvideErrorMetadata + std::error::Error + 'static,
    R: std::fmt::Debug + 'static,
{
    let (code, detail) = match err {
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
    };

    match code.as_str() {
        "ExpiredTokenException"
        | "ExpiredToken"
        | "InvalidClientTokenId"
        | "UnrecognizedClientException"
        | "SignatureDoesNotMatch"
        | "InvalidSignatureException" => format!(
            "Credentials for profile '{profile}' are not usable ({detail}). \
             Run `aws sso login --profile {profile}` and try again."
        ),
        "AccessDeniedException"
        | "AccessDenied"
        | "UnauthorizedOperation"
        | "ForbiddenException" => {
            format!("Not permitted ({detail}). Check the IAM policy for profile '{profile}'.")
        }
        "TargetNotConnected" => format!(
            "This node is not connected to Session Manager ({detail}). \
             Confirm the SSM Agent is running and the instance has an instance profile."
        ),
        "ProfileNotFound" => format!("AWS profile '{profile}' was not found ({detail})."),
        _ if detail.is_empty() => format!("AWS request failed for profile '{profile}'."),
        _ => format!("{detail} (profile '{profile}')"),
    }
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
        assert_eq!(
            resolve_region(Some(" us-east-2 "), None, None),
            "us-east-2"
        );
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
}
