//! Lists the SSM-managed instances a profile can see.

use std::collections::HashSet;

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
/// Uses the SDK paginator rather than a hand-rolled `NextToken` loop: the
/// paginator stops if the service repeats a token, where a manual loop would
/// spin forever. `page_size` is the API maximum (50).
///
/// Nodes registering or deregistering mid-pagination can appear on two pages,
/// so ids are deduped — the UI keys its rows on `instance_id`.
///
/// This is *not* every EC2 instance in the region: stopped, terminated and
/// never-registered instances are excluded by the API. It can also contain
/// non-EC2 nodes (`mi-`, IoT, Cloud Connector).
pub async fn list(profile: &str, region: &str) -> Result<Vec<SsmInstance>, String> {
    let config = client::load(profile, region).await;
    let ssm = aws_sdk_ssm::Client::new(&config);

    let found = ssm
        .describe_instance_information()
        .into_paginator()
        .page_size(50)
        .items()
        .send()
        .collect::<Result<Vec<_>, _>>()
        .await
        .map_err(|err| client::explain(profile, &err))?;

    let mut seen = HashSet::new();

    Ok(found
        .iter()
        .map(from_sdk)
        .filter(|instance| seen.insert(instance.instance_id.clone()))
        .collect())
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
