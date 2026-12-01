//! Dev helper: prints what the app sees on this machine, without opening a
//! window.
//!
//! ```text
//! cargo run --example probe
//! cargo run --example probe -- --plugin
//! cargo run --example probe -- --instances --profile dev [--region eu-west-1]
//! cargo run --example probe -- --instances --profile dev --query web01
//! ```

use std::collections::HashSet;
use std::env;

use ssm_manager_lib::aws::instances::SsmInstance;
use ssm_manager_lib::aws::{client, i18n, instances, profiles, session};

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();

    if args.iter().any(|arg| arg == "--plugin") {
        match session::find_plugin() {
            Some(path) => println!("session-manager-plugin: {}", path.display()),
            None => {
                eprintln!("{}", session::plugin_missing_message());
                std::process::exit(1);
            }
        }
        return;
    }

    if args.iter().any(|arg| arg == "--instances") {
        let Some(profile) = flag_value(&args, "--profile") else {
            eprintln!("--instances requires --profile <name>");
            std::process::exit(2);
        };
        list_instances(
            &profile,
            flag_value(&args, "--region").as_deref(),
            flag_value(&args, "--query").as_deref(),
        );
        return;
    }

    println!("{:#?}", ssm_manager_lib::aws::env_info());

    let profiles = match ssm_manager_lib::aws::list() {
        Ok(profiles) => profiles,
        Err(error) => {
            eprintln!("list failed: {error}");
            std::process::exit(1);
        }
    };

    for profile in &profiles {
        println!("\n--- {}", profile.name);
        println!("{profile:#?}");
        match ssm_manager_lib::aws::check(&profile.name, i18n::Lang::En) {
            Ok(check) => println!("check: {check:#?}"),
            Err(error) => println!("check failed: {error}"),
        }
    }
}

fn list_instances(profile: &str, selected_region: Option<&str>, query: Option<&str>) {
    let region = client::region_for(selected_region, profiles::region_of(profile).as_deref());
    println!("profile {profile} in {region}");

    let result = match query {
        Some(query) => {
            println!("searching for {query:?}");
            tauri::async_runtime::block_on(instances::search(profile, &region, query))
                .map(|found| (found, 1))
        }
        None => drain(profile, &region),
    };

    match result {
        Ok((found, _pages)) if found.is_empty() => {
            println!("no managed instances matched in {region}")
        }
        Ok((found, pages)) => {
            println!("{} managed instance(s) over {pages} page(s):", found.len());
            for instance in &found {
                println!(
                    "  {}  {:<12} {}  {}  {}",
                    instance.instance_id,
                    instance.ping_status.as_deref().unwrap_or("?"),
                    instance.computer_name.as_deref().unwrap_or("-"),
                    instance.ip_address.as_deref().unwrap_or("-"),
                    instance.platform_name.as_deref().unwrap_or("-"),
                );
            }
        }
        Err(error) => {
            eprintln!("failed: {error}");
            std::process::exit(1);
        }
    }
}

/// Walks every page the way the app's Load more button does, one window at a
/// time. Stops early if the service ever repeats a token.
fn drain(profile: &str, region: &str) -> Result<(Vec<SsmInstance>, usize), String> {
    tauri::async_runtime::block_on(async move {
        let mut all: Vec<SsmInstance> = Vec::new();
        let mut seen_tokens: HashSet<String> = HashSet::new();
        let mut cursor: Option<String> = None;
        let mut pages = 0;

        loop {
            let page =
                instances::page(profile, region, cursor.as_deref(), instances::MAX_PAGE).await?;

            pages += 1;
            all.extend(page.items);

            match page.next_cursor {
                Some(next) => {
                    if !seen_tokens.insert(next.clone()) {
                        break;
                    }
                    cursor = Some(next);
                }
                None => break,
            }
        }

        Ok((all, pages))
    })
}

fn flag_value(args: &[String], flag: &str) -> Option<String> {
    args.iter()
        .position(|arg| arg == flag)
        .and_then(|index| args.get(index + 1))
        .cloned()
}
