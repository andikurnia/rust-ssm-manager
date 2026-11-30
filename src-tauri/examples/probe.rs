//! Dev helper: prints what the app sees on this machine, without opening a
//! window. Run with `cargo run --example probe`.

fn main() {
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
        match ssm_manager_lib::aws::check(&profile.name) {
            Ok(check) => println!("check: {check:#?}"),
            Err(error) => println!("check failed: {error}"),
        }
    }
}
