//! Region discovery for the picker.
//!
//! The picker should reflect the account, not a bundled list: EC2's
//! `DescribeRegions` answers with the regions that account can actually use.
//! Accounts whose policy omits `ec2:DescribeRegions` still get a real list
//! from the global-infrastructure public parameters, which are partition-wide
//! rather than account-scoped.

use super::client;

/// Direct children of this path are one parameter per active region in the
/// partition: `/aws/service/global-infrastructure/regions/<code>`.
const PUBLIC_REGION_PATH: &str = "/aws/service/global-infrastructure/regions";

/// The public-parameter subtree is only served from a handful of regions, so
/// the query is pinned to one that answers instead of trusting the profile's.
/// GovCloud and China are separate partitions and cannot read the commercial
/// endpoint.
fn public_parameter_region(region: &str) -> &'static str {
    let region = region.trim();
    if region.starts_with("cn-") {
        "cn-north-1"
    } else if region.starts_with("us-gov-") {
        "us-gov-west-1"
    } else {
        "us-east-1"
    }
}

/// Regions the profile's account can use.
///
/// `DescribeRegions` (enabled regions only) is the normal answer; a refused or
/// empty call falls through to the public parameter list, which needs a
/// different permission and is broader than the account. Everything failing is
/// the caller's cue to keep its bundled fallback list.
pub async fn available(profile: &str, region: &str) -> Result<Vec<String>, String> {
    let config = client::load(profile, region).await;
    let ec2 = aws_sdk_ec2::Client::new(&config);

    if let Ok(out) = ec2.describe_regions().send().await {
        let names = tidy(out.regions().iter().filter_map(|entry| entry.region_name()));
        if !names.is_empty() {
            return Ok(names);
        }
    }

    public_parameters(profile, region).await
}

async fn public_parameters(profile: &str, region: &str) -> Result<Vec<String>, String> {
    let config = client::load(profile, public_parameter_region(region)).await;
    let ssm = aws_sdk_ssm::Client::new(&config);

    let pages = ssm
        .get_parameters_by_path()
        .path(PUBLIC_REGION_PATH)
        .into_paginator()
        .send()
        .collect::<Result<Vec<_>, _>>()
        .await
        .map_err(|err| client::explain(profile, &err))?;

    Ok(tidy(
        pages
            .iter()
            .flat_map(|page| page.parameters())
            .filter_map(|parameter| parameter.name())
            .filter_map(region_code),
    ))
}

/// The code at the end of a direct child of the region path. Nested children
/// (a region's `longName`, say) and unrelated names are not region codes.
fn region_code(name: &str) -> Option<&str> {
    let code = name.strip_prefix(PUBLIC_REGION_PATH)?.strip_prefix('/')?;
    (!code.is_empty() && !code.contains('/')).then_some(code)
}

/// Trim, drop blanks, deduplicate and sort, so the picker order is stable.
fn tidy<'a>(names: impl IntoIterator<Item = &'a str>) -> Vec<String> {
    let mut out: Vec<String> = names
        .into_iter()
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .map(str::to_string)
        .collect();
    out.sort();
    out.dedup();
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn region_codes_come_only_from_direct_children() {
        assert_eq!(
            region_code("/aws/service/global-infrastructure/regions/eu-west-1"),
            Some("eu-west-1")
        );
        assert_eq!(
            region_code("/aws/service/global-infrastructure/regions/eu-west-1/longName"),
            None
        );
        assert_eq!(region_code(PUBLIC_REGION_PATH), None);
        assert_eq!(
            region_code("/aws/service/global-infrastructure/services/ssm"),
            None
        );
    }

    #[test]
    fn tidy_trims_drops_blanks_dedupes_and_sorts() {
        assert_eq!(
            tidy([" us-east-1 ", "", "eu-west-1", "us-east-1", "  "]),
            vec!["eu-west-1", "us-east-1"]
        );
    }

    #[test]
    fn public_parameters_are_queried_from_a_region_that_serves_them() {
        assert_eq!(public_parameter_region("eu-north-1"), "us-east-1");
        assert_eq!(public_parameter_region("ca-west-1"), "us-east-1");
        assert_eq!(public_parameter_region("us-gov-east-1"), "us-gov-west-1");
        assert_eq!(public_parameter_region("cn-north-1"), "cn-north-1");
    }
}
