//! Lists the SSM-managed instances a profile can see.

use serde::Serialize;

use super::client;
use super::profiles::iso_from_epoch;

#[derive(Serialize, Debug, Clone, PartialEq, Eq)]
pub struct SsmInstance {
    pub instance_id: String,
    /// Hostname. The EC2 `Name` tag is *not* available from SSM; see the
    /// module docs in `instances.rs` and the project README.
    pub computer_name: Option<String>,
    pub ip_address: Option<String>,
    pub platform_type: Option<String>,
    pub platform_name: Option<String>,
    pub platform_version: Option<String>,
    pub ping_status: Option<String>,
    pub last_ping: Option<String>,
    pub agent_version: Option<String>,
    pub iam_role: Option<String>,
    pub resource_type: Option<String>,
}

/// Every SSM-managed node the profile can see in `region`.
///
/// Paginates on `NextToken` (the API caps a page at 50) so large accounts are
/// not truncated.
pub async fn list(profile: &str, region: &str) -> Result<Vec<SsmInstance>, String> {
    let config = client::load(profile, region).await;
    let ssm = aws_sdk_ssm::Client::new(&config);

    let mut instances = Vec::new();
    let mut next_token: Option<String> = None;

    loop {
        let page = ssm
            .describe_instance_information()
            .max_results(50)
            .set_next_token(next_token)
            .send()
            .await
            .map_err(|err| client::explain(profile, &err))?;

        instances.extend(page.instance_information_list().iter().map(from_sdk));

        match page.next_token().filter(|token| !token.is_empty()) {
            Some(token) => next_token = Some(token.to_string()),
            None => break,
        }
    }

    Ok(instances)
}

fn from_sdk(info: &aws_sdk_ssm::types::InstanceInformation) -> SsmInstance {
    SsmInstance {
        instance_id: info.instance_id().unwrap_or_default().to_string(),
        computer_name: opt_str(info.computer_name()),
        ip_address: opt_str(info.ip_address()),
        platform_type: opt_str(info.platform_type().map(|value| value.as_str())),
        platform_name: opt_str(info.platform_name()),
        platform_version: opt_str(info.platform_version()),
        ping_status: opt_str(info.ping_status().map(|value| value.as_str())),
        last_ping: info
            .last_ping_date_time()
            .map(|when| iso_from_epoch(when.secs())),
        agent_version: opt_str(info.agent_version()),
        iam_role: opt_str(info.iam_role()),
        resource_type: opt_str(info.resource_type().map(|value| value.as_str())),
    }
}

fn opt_str(value: Option<&str>) -> Option<String> {
    value
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
}
