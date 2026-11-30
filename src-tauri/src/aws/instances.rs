//! Lists the SSM-managed instances a profile can see.

use std::collections::HashSet;

use serde::Serialize;

use super::client;
use super::profiles::iso_from_epoch;

/// API maximum for `MaxResults`.
pub const MAX_PAGE: i32 = 50;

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

/// One window onto the fleet, with the cursor for the next window.
#[derive(Serialize, Debug)]
pub struct InstancePage {
    pub items: Vec<SsmInstance>,
    /// Opaque continuation token; `None` when the fleet is exhausted.
    pub next_cursor: Option<String>,
}

/// A single page of managed nodes, continuing from `cursor`.
///
/// `DescribeInstanceInformation` accepts `MaxResults` in 5..=50, so `limit` is
/// clamped rather than passed through — an out-of-range value is a 400.
pub async fn page(
    profile: &str,
    region: &str,
    cursor: Option<&str>,
    limit: i32,
) -> Result<InstancePage, String> {
    let config = client::load(profile, region).await;
    let ssm = aws_sdk_ssm::Client::new(&config);

    let out = ssm
        .describe_instance_information()
        .max_results(limit.clamp(5, MAX_PAGE))
        .set_next_token(cursor.map(str::to_string))
        .send()
        .await
        .map_err(|err| client::explain(profile, &err))?;

    Ok(InstancePage {
        items: out
            .instance_information_list()
            .iter()
            .map(from_sdk)
            .collect(),
        next_cursor: out
            .next_token()
            .filter(|token| !token.is_empty())
            .map(str::to_string),
    })
}

/// Every managed node matching `query`.
///
/// The API can only filter on exact values (`InstanceIds`, tags, status), so it
/// cannot substring-match; instead this drains every page through the SDK
/// paginator and filters here. The result is therefore complete no matter how
/// little the UI has loaded so far.
pub async fn search(profile: &str, region: &str, query: &str) -> Result<Vec<SsmInstance>, String> {
    let config = client::load(profile, region).await;
    let ssm = aws_sdk_ssm::Client::new(&config);

    let found = ssm
        .describe_instance_information()
        .into_paginator()
        .page_size(MAX_PAGE)
        .items()
        .send()
        .collect::<Result<Vec<_>, _>>()
        .await
        .map_err(|err| client::explain(profile, &err))?;

    let terms = terms(query);
    let mut seen = HashSet::new();
    let mut candidates: Vec<(SsmInstance, String)> = Vec::new();

    for instance in found.iter().map(from_sdk) {
        // Registrations changing mid-pagination can surface a node twice.
        if seen.insert(instance.instance_id.clone()) {
            let haystack = searchable(&instance);
            candidates.push((instance, haystack));
        }
    }

    if terms.is_empty() {
        return Ok(candidates
            .into_iter()
            .map(|(instance, _)| instance)
            .collect());
    }

    // Prefer outright substring matches; only fall back to the looser
    // subsequence rule when nothing contains the query, so `web01` can still
    // find `web-server-01` without making every short query match everything.
    let strict: Vec<SsmInstance> = candidates
        .iter()
        .filter(|(_, haystack)| terms.iter().all(|term| haystack.contains(term)))
        .map(|(instance, _)| instance.clone())
        .collect();

    if !strict.is_empty() {
        return Ok(strict);
    }

    Ok(candidates
        .into_iter()
        .filter(|(_, haystack)| terms.iter().all(|term| is_subsequence(term, haystack)))
        .map(|(instance, _)| instance)
        .collect())
}

/// Whitespace-separated, lower-cased query terms. Every term must match.
fn terms(query: &str) -> Vec<String> {
    query
        .to_lowercase()
        .split_whitespace()
        .map(str::to_string)
        .collect()
}

fn searchable(instance: &SsmInstance) -> String {
    [
        instance.instance_id.as_str(),
        instance.computer_name.as_deref().unwrap_or(""),
        instance.ip_address.as_deref().unwrap_or(""),
        instance.platform_name.as_deref().unwrap_or(""),
        instance.platform_type.as_deref().unwrap_or(""),
        instance.platform_version.as_deref().unwrap_or(""),
        instance.iam_role.as_deref().unwrap_or(""),
        instance.resource_type.as_deref().unwrap_or(""),
    ]
    .join(" ")
    .to_lowercase()
}

/// `needle`'s characters appear in order inside `haystack`.
fn is_subsequence(needle: &str, haystack: &str) -> bool {
    let needle: Vec<char> = needle.chars().collect();
    if needle.is_empty() {
        return true;
    }

    let mut index = 0;
    for character in haystack.chars() {
        if character == needle[index] {
            index += 1;
            if index == needle.len() {
                return true;
            }
        }
    }
    false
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

#[cfg(test)]
mod tests {
    use super::*;

    fn instance(id: &str, host: &str, ip: &str) -> SsmInstance {
        SsmInstance {
            instance_id: id.to_string(),
            computer_name: Some(host.to_string()),
            ip_address: Some(ip.to_string()),
            platform_type: Some("Linux".to_string()),
            platform_name: Some("Amazon Linux".to_string()),
            platform_version: Some("2023".to_string()),
            ping_status: Some("Online".to_string()),
            last_ping: None,
            agent_version: None,
            iam_role: None,
            resource_type: Some("EC2Instance".to_string()),
        }
    }

    #[test]
    fn terms_are_lower_cased_and_split_on_whitespace() {
        assert_eq!(terms("  Web-01  10.0.0.5 "), vec!["web-01", "10.0.0.5"]);
        assert!(terms("   ").is_empty());
    }

    #[test]
    fn every_term_must_match() {
        let target = instance("i-abc", "web-01", "10.0.0.5");
        let haystack = searchable(&target);

        assert!(terms("web 10.0").iter().all(|term| haystack.contains(term)));
        assert!(!terms("web db").iter().all(|term| haystack.contains(term)));
    }

    #[test]
    fn matches_across_every_field() {
        let target = instance("i-02573cafcfEXAMPLE", "db-primary", "10.0.0.9");
        let haystack = searchable(&target);

        assert!(haystack.contains("i-02573"));
        assert!(haystack.contains("db-primary"));
        assert!(haystack.contains("10.0.0.9"));
        assert!(haystack.contains("amazon linux"));
        assert!(haystack.contains("ec2instance"));
    }

    #[test]
    fn subsequence_finds_hyphenated_variants() {
        assert!(is_subsequence("web01", "web-server-01"));
        assert!(is_subsequence("db", "db-primary"));
        assert!(!is_subsequence("xyz", "web-server-01"));
        assert!(!is_subsequence("web01x", "web-server-01"));
    }

    #[test]
    fn subsequence_handles_multibyte_needles() {
        assert!(is_subsequence("éé", "caféé"));
        assert!(!is_subsequence("ééé", "café"));
    }

    #[test]
    fn empty_needle_matches_everything() {
        assert!(is_subsequence("", "anything"));
    }
}
