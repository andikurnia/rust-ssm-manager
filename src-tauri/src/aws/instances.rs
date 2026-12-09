//! Lists the SSM-managed instances a profile can see.

use std::collections::{HashMap, HashSet};

use serde::Serialize;

use super::client;
use super::profiles::iso_from_epoch;

/// API maximum for `MaxResults`.
pub const MAX_PAGE: i32 = 50;

/// One EC2 tag. Kept separate from the node list because
/// `DescribeInstanceInformation` returns no tags at all — they come from a
/// second, EC2-side call.
#[derive(Serialize, Debug, Clone, PartialEq, Eq)]
pub struct InstanceTag {
    pub key: String,
    pub value: Option<String>,
}

#[derive(Serialize, Debug, Clone, PartialEq, Eq)]
pub struct SsmInstance {
    pub instance_id: String,
    /// Hostname. The EC2 `Name` tag is *not* available from SSM; see the
    /// module docs in `instances.rs` and the project README.
    pub computer_name: Option<String>,
    pub ip_address: Option<String>,
    /// Public address from EC2. SSM reports only the private one, and a
    /// private-only instance legitimately has none; the value is filled in
    /// best-effort after the SSM page is built.
    pub public_ip: Option<String>,
    pub platform_type: Option<String>,
    pub platform_name: Option<String>,
    pub platform_version: Option<String>,
    pub ping_status: Option<String>,
    pub last_ping: Option<String>,
    pub agent_version: Option<String>,
    pub iam_role: Option<String>,
    pub resource_type: Option<String>,
    /// EC2 tags, looked up once the node list is known.
    pub tags: Vec<InstanceTag>,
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

    let mut items: Vec<SsmInstance> = out
        .instance_information_list()
        .iter()
        .map(from_sdk)
        .collect();

    attach_tags(&config, &mut items).await;
    attach_public_ips(&config, &mut items).await;

    Ok(InstancePage {
        items,
        next_cursor: out
            .next_token()
            .filter(|token| !token.is_empty())
            .map(str::to_string),
    })
}

/// One node's ping status, the fallback probe when `DescribeSessions` is
/// refused: `DescribeInstanceInformation` is already required for the list,
/// so a policy that allows the workspace allows this. `None` means the
/// target is no longer registered at all — it cannot host a live session.
pub async fn ping_status(
    profile: &str,
    region: &str,
    target: &str,
) -> Result<Option<String>, client::ProbeFailure> {
    let config = client::load(profile, region).await;
    let ssm = aws_sdk_ssm::Client::new(&config);

    let filter = aws_sdk_ssm::types::InstanceInformationStringFilter::builder()
        .key("InstanceIds")
        .values(target)
        .build()
        // Both required fields are set above, so this cannot fail.
        .expect("instance filter with its key and value");

    let out = ssm
        .describe_instance_information()
        .set_filters(Some(vec![filter]))
        .send()
        .await
        .map_err(|err| client::classify_error(profile, &err))?;

    Ok(out
        .instance_information_list()
        .first()
        .and_then(|found| found.ping_status().map(|value| value.as_str().to_string())))
}

/// The cheapest call that proves this profile can reach AWS: one small page
/// of the same list the workspace shows. Permission refusals surface as
/// [`client::ProbeFailure::Service`] rather than being mistaken for an
/// outage — AWS answered, so the network is fine.
pub async fn probe(profile: &str, region: &str) -> Result<(), client::ProbeFailure> {
    let config = client::load(profile, region).await;
    let ssm = aws_sdk_ssm::Client::new(&config);

    ssm.describe_instance_information()
        .max_results(5)
        .send()
        .await
        .map(|_| ())
        .map_err(|err| client::classify_error(profile, &err))
}

/// Every managed node matching `query`.
///
/// Two paths. A literal `key=value` is filtered by AWS itself as `tag:<key>`,
/// which costs two calls instead of a full scan. Anything else — including a
/// partial tag value such as `Env=pro` — drains every page through the SDK
/// paginator and filters here, so results stay complete no matter how little
/// the UI has loaded so far.
pub async fn search(profile: &str, region: &str, query: &str) -> Result<Vec<SsmInstance>, String> {
    let config = client::load(profile, region).await;

    if let Some((key, value)) = parse_tag_query(query) {
        let by_tag = search_by_tag(profile, &config, key, value).await?;
        if !by_tag.is_empty() {
            return Ok(by_tag);
        }
        // No exact tag match. Fall through so a partial value still resolves
        // by substring, exactly as it did before this path existed.
    }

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

    let mut seen = HashSet::new();
    let mut candidates: Vec<SsmInstance> = Vec::new();

    for instance in found.iter().map(from_sdk) {
        // Registrations changing mid-pagination can surface a node twice.
        if seen.insert(instance.instance_id.clone()) {
            candidates.push(instance);
        }
    }

    // Tags must exist before matching: a query can be a tag value, so the whole
    // fleet is tagged here rather than only the rows that survive filtering.
    attach_tags(&config, &mut candidates).await;

    let mut matches = select_matches(query, &candidates);
    attach_public_ips(&config, &mut matches).await;

    Ok(matches)
}

/// The rows of `candidates` a query selects.
///
/// Every whitespace-separated term must appear. A strict substring pass runs
/// first; only when it finds nothing does the looser subsequence pass run, so
/// `web01` still resolves `web-server-01` without weakening the exact matches
/// that already worked. An empty query keeps every row.
fn select_matches(query: &str, candidates: &[SsmInstance]) -> Vec<SsmInstance> {
    let terms = terms(query);
    let haystacks: Vec<String> = candidates.iter().map(searchable).collect();

    let pick = |loose: bool| -> Vec<SsmInstance> {
        candidates
            .iter()
            .zip(&haystacks)
            .filter(|(_, haystack)| {
                terms.iter().all(|term| {
                    if loose {
                        is_subsequence(term, haystack)
                    } else {
                        haystack.contains(term)
                    }
                })
            })
            .map(|(instance, _)| instance.clone())
            .collect()
    };

    if terms.is_empty() {
        return pick(false);
    }

    let strict = pick(false);
    if !strict.is_empty() {
        return strict;
    }

    pick(true)
}

/// A literal `key=value` query, which `DescribeInstanceInformation` can filter
/// server-side as `tag:<key>`.
///
/// Returns `None` for anything that is not a clean tag reference — a bare
/// value, an empty half, or whitespace inside the key — so those keep taking
/// the normal substring path.
fn parse_tag_query(query: &str) -> Option<(&str, &str)> {
    let (key, value) = query.trim().split_once('=')?;
    let key = key.trim();
    let value = value.trim();

    if key.is_empty() || value.is_empty() || key.chars().any(char::is_whitespace) {
        return None;
    }

    Some((key, value))
}

/// One tag lookup instead of a full fleet scan.
///
/// AWS documents that tag filters cannot be combined with other filter types,
/// so this only ever sends the single `tag:<key>` filter.
async fn search_by_tag(
    profile: &str,
    config: &aws_config::SdkConfig,
    key: &str,
    value: &str,
) -> Result<Vec<SsmInstance>, String> {
    let ssm = aws_sdk_ssm::Client::new(config);

    let filter = aws_sdk_ssm::types::InstanceInformationStringFilter::builder()
        .key(format!("tag:{key}"))
        .set_values(Some(vec![value.to_string()]))
        .build()
        .map_err(|err| format!("could not build the tag filter: {err}"))?;

    let found = ssm
        .describe_instance_information()
        .set_filters(Some(vec![filter]))
        .into_paginator()
        .page_size(MAX_PAGE)
        .items()
        .send()
        .collect::<Result<Vec<_>, _>>()
        .await
        .map_err(|err| client::explain(profile, &err))?;

    let mut seen = HashSet::new();
    let mut matched: Vec<SsmInstance> = found
        .iter()
        .map(from_sdk)
        .filter(|instance| seen.insert(instance.instance_id.clone()))
        .collect();

    attach_tags(config, &mut matched).await;
    attach_public_ips(config, &mut matched).await;

    Ok(matched)
}

/// Fills in `tags` for every item from a single bulk EC2 call.
///
/// Best effort: without `ec2:DescribeTags` the tags simply stay empty rather
/// than failing a list that is otherwise useful.
async fn attach_tags(config: &aws_config::SdkConfig, items: &mut [SsmInstance]) {
    if items.is_empty() {
        return;
    }

    let ids: Vec<String> = items.iter().map(|item| item.instance_id.clone()).collect();
    let mut tags = fetch_tags(config, &ids).await;

    for item in items.iter_mut() {
        if let Some(mut found) = tags.remove(&item.instance_id) {
            sort_tags(&mut found);
            item.tags = found;
        }
    }
}

/// `DescribeTags` takes the resource ids as one filter value list, so a large
/// fleet is chunked rather than sent as a single enormous request.
async fn fetch_tags(
    config: &aws_config::SdkConfig,
    ids: &[String],
) -> HashMap<String, Vec<InstanceTag>> {
    let mut found: HashMap<String, Vec<InstanceTag>> = HashMap::new();
    let ec2 = aws_sdk_ec2::Client::new(config);

    for chunk in ids.chunks(200) {
        let filter = aws_sdk_ec2::types::Filter::builder()
            .name("resource-id")
            .set_values(Some(chunk.to_vec()))
            .build();

        let Ok(page) = ec2
            .describe_tags()
            .set_filters(Some(vec![filter]))
            .send()
            .await
        else {
            return found;
        };

        for tag in page.tags() {
            let Some(id) = tag.resource_id() else {
                continue;
            };
            found.entry(id.to_string()).or_default().push(InstanceTag {
                key: tag.key().unwrap_or_default().to_string(),
                value: tag.value().map(str::to_string),
            });
        }
    }

    found
}

fn sort_tags(tags: &mut [InstanceTag]) {
    tags.sort_by(|a, b| a.key.cmp(&b.key));
}

/// Fills in `public_ip` for every item from a single bulk EC2 call.
///
/// Best effort: without `ec2:DescribeInstances` the field simply stays empty
/// rather than failing a list that is otherwise useful — and instances with no
/// public address are indistinguishable from that refusal, which is fine.
async fn attach_public_ips(config: &aws_config::SdkConfig, items: &mut [SsmInstance]) {
    if items.is_empty() {
        return;
    }

    let ids: Vec<String> = items.iter().map(|item| item.instance_id.clone()).collect();
    let mut found = fetch_public_ips(config, &ids).await;

    for item in items.iter_mut() {
        item.public_ip = found.remove(&item.instance_id);
    }
}

/// `DescribeInstances` in chunks, keeping only instances that have a public
/// address. SSM can also report non-EC2 managed nodes, which never do.
async fn fetch_public_ips(
    config: &aws_config::SdkConfig,
    ids: &[String],
) -> HashMap<String, String> {
    let mut found: HashMap<String, String> = HashMap::new();
    let ec2 = aws_sdk_ec2::Client::new(config);

    for chunk in ids.chunks(200) {
        let Ok(page) = ec2
            .describe_instances()
            .set_instance_ids(Some(chunk.to_vec()))
            .send()
            .await
        else {
            return found;
        };

        for reservation in page.reservations() {
            for instance in reservation.instances() {
                let (Some(id), Some(ip)) = (instance.instance_id(), instance.public_ip_address())
                else {
                    continue;
                };
                found.insert(id.to_string(), ip.to_string());
            }
        }
    }

    found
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
    let mut parts = vec![
        instance.instance_id.clone(),
        instance.computer_name.clone().unwrap_or_default(),
        instance.ip_address.clone().unwrap_or_default(),
        instance.public_ip.clone().unwrap_or_default(),
        instance.platform_name.clone().unwrap_or_default(),
        instance.platform_type.clone().unwrap_or_default(),
        instance.platform_version.clone().unwrap_or_default(),
        instance.iam_role.clone().unwrap_or_default(),
        instance.resource_type.clone().unwrap_or_default(),
    ];

    // `key=value` contains both halves as substrings, so `Env=prod`, `prod`
    // and `env` all match without needing three separate rules.
    parts.extend(
        instance
            .tags
            .iter()
            .map(|tag| format!("{}={}", tag.key, tag.value.as_deref().unwrap_or(""))),
    );

    parts.join(" ").to_lowercase()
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
        public_ip: None,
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
        tags: Vec::new(),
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
            public_ip: None,
            platform_type: Some("Linux".to_string()),
            platform_name: Some("Amazon Linux".to_string()),
            platform_version: Some("2023".to_string()),
            ping_status: Some("Online".to_string()),
            last_ping: None,
            agent_version: None,
            iam_role: None,
            resource_type: Some("EC2Instance".to_string()),
            tags: Vec::new(),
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
        let mut target = instance("i-02573cafcfEXAMPLE", "db-primary", "10.0.0.9");
        target.public_ip = Some("54.1.2.3".to_string());
        let haystack = searchable(&target);

        assert!(haystack.contains("i-02573"));
        assert!(haystack.contains("db-primary"));
        assert!(haystack.contains("10.0.0.9"));
        assert!(haystack.contains("54.1.2.3"));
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

    #[test]
    fn parses_literal_tag_queries() {
        assert_eq!(parse_tag_query("Env=prod"), Some(("Env", "prod")));
        assert_eq!(parse_tag_query("  Env = prod  "), Some(("Env", "prod")));
        assert_eq!(
            parse_tag_query("Name=web server"),
            Some(("Name", "web server"))
        );
        assert_eq!(parse_tag_query("prod"), None);
        assert_eq!(parse_tag_query("Env="), None);
        assert_eq!(parse_tag_query("=prod"), None);
        assert_eq!(parse_tag_query("two words=x"), None);
    }

    #[test]
    fn haystack_includes_tags_as_key_value() {
        let mut target = instance("i-abc", "web-01", "10.0.0.5");
        target.tags.push(InstanceTag {
            key: "Env".to_string(),
            value: Some("prod".to_string()),
        });

        let haystack = searchable(&target);

        assert!(haystack.contains("env=prod"));
        assert!(haystack.contains("prod"));
        assert!(haystack.contains("env"));
    }

    #[test]
    fn tags_are_sorted_by_key() {
        let mut tags = vec![
            InstanceTag {
                key: "zone".to_string(),
                value: Some("a".to_string()),
            },
            InstanceTag {
                key: "Name".to_string(),
                value: Some("web".to_string()),
            },
            InstanceTag {
                key: "env".to_string(),
                value: None,
            },
        ];

        sort_tags(&mut tags);

        let keys: Vec<&str> = tags.iter().map(|tag| tag.key.as_str()).collect();
        assert_eq!(keys, vec!["Name", "env", "zone"]);
    }

    fn ids(instances: &[SsmInstance]) -> Vec<&str> {
        instances
            .iter()
            .map(|instance| instance.instance_id.as_str())
            .collect()
    }

    #[test]
    fn empty_query_returns_everything() {
        let fleet = vec![
            instance("i-1", "web-01", "10.0.0.1"),
            instance("i-2", "db-01", "10.0.0.2"),
        ];
        assert_eq!(ids(&select_matches("", &fleet)), vec!["i-1", "i-2"]);
        assert_eq!(ids(&select_matches("   ", &fleet)), vec!["i-1", "i-2"]);
    }

    #[test]
    fn strict_substring_matches_win() {
        let fleet = vec![
            instance("i-1", "web-01", "10.0.0.1"),
            instance("i-2", "db-01", "10.0.0.2"),
        ];

        assert_eq!(ids(&select_matches("web", &fleet)), vec!["i-1"]);
        assert_eq!(ids(&select_matches("10.0.0.2", &fleet)), vec!["i-2"]);
        // Case-insensitive.
        assert_eq!(ids(&select_matches("WEB", &fleet)), vec!["i-1"]);
        // No match at all.
        assert!(select_matches("zzz", &fleet).is_empty());
    }

    #[test]
    fn select_matches_requires_every_term() {
        let fleet = vec![
            instance("i-1", "web-01", "10.0.0.1"),
            instance("i-2", "web-02", "10.0.0.9"),
        ];

        assert_eq!(ids(&select_matches("web 01", &fleet)), vec!["i-1"]);
        assert_eq!(ids(&select_matches("web 9", &fleet)), vec!["i-2"]);
        assert!(select_matches("web 7", &fleet).is_empty());
    }

    #[test]
    fn loose_pass_only_runs_when_strict_finds_nothing() {
        let fleet = vec![
            // `web01` is a subsequence of this host but not a substring.
            instance("i-1", "web-server-01", "10.0.0.1"),
            instance("i-2", "web01", "10.0.0.2"),
        ];

        // `web01` matches i-2 strictly, so the loose pass never runs and i-1
        // (which would also match loosely) is correctly absent.
        assert_eq!(ids(&select_matches("web01", &fleet)), vec!["i-2"]);

        // With no strict match anywhere, the loose pass recovers i-1.
        let only_loose = vec![instance("i-1", "web-server-01", "10.0.0.1")];
        assert_eq!(ids(&select_matches("web01", &only_loose)), vec!["i-1"]);
    }

    #[test]
    fn matches_a_tag_value() {
        let mut fleet = vec![
            instance("i-1", "web-01", "10.0.0.1"),
            instance("i-2", "db-01", "10.0.0.2"),
        ];
        fleet[0].tags.push(InstanceTag {
            key: "Env".to_string(),
            value: Some("prod".to_string()),
        });
        fleet[1].tags.push(InstanceTag {
            key: "Env".to_string(),
            value: Some("staging".to_string()),
        });

        assert_eq!(ids(&select_matches("Env=prod", &fleet)), vec!["i-1"]);
        assert_eq!(ids(&select_matches("prod", &fleet)), vec!["i-1"]);
        assert_eq!(ids(&select_matches("env=staging", &fleet)), vec!["i-2"]);
    }
}
