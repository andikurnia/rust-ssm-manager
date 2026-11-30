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
    E: ProvideErrorMetadata + std::fmt::Display,
{
    let (code, message) = match err {
        SdkError::ServiceError(inner) => (
            inner.err().code().unwrap_or_default().to_string(),
            inner.err().message().unwrap_or_default().to_string(),
        ),
        other => (String::new(), other.to_string()),
    };

    let detail = if message.is_empty() {
        code.clone()
    } else if code.is_empty() {
        message.clone()
    } else {
        format!("{code}: {message}")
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
}
