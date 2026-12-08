# Contributing to rust-ssm-manager

Thank you for your interest in contributing to **rust-ssm-manager**! Bug reports, feature ideas, documentation improvements, and pull requests are all welcome.

## Code of Conduct

Keep all discussions, issues, and pull requests constructive, respectful, and focused on the project. Treat contributors and maintainers fairly.

## Getting Started

1. **Fork the repository** on GitHub (`https://github.com/andikurnia/rust-ssm-manager`) and clone your fork locally:
    ```bash
    git clone [https://github.com/](https://github.com/)<your-username>/rust-ssm-manager.git
    cd rust-ssm-manager
    git remote add upstream [https://github.com/andikurnia/rust-ssm-manager.git](https://github.com/andikurnia/rust-ssm-manager.git)
    ```

2. **Create a branch** from an up-to-date `main` branch for your work:
    ```bash
    git checkout main
    git pull upstream main
    git checkout -b feat/your-feature-name
    # or
    git checkout -b fix/your-bug-fix
    ```


3. **Set up your development environment:**
* Install the current stable **Rust** toolchain (`rustup`), **Node.js**, and any system dependencies required by **Tauri** on your target OS.
* Ensure your local environment has AWS credentials or test profiles configured if you are testing AWS Systems Manager (SSM) session workflows—never commit real AWS keys, account IDs, or session tokens.



## How to Contribute

### Reporting Bugs

Before opening an issue, check [existing issues](https://www.google.com/search?q=https://github.com/andikurnia/rust-ssm-manager/issues) to see if it is already tracked. When filing a bug report, include:

* A clear title and concise summary of the problem.
* Exact steps to reproduce the issue.
* Expected behavior vs. actual behavior.
* Your OS, Rust/Node versions, and `rust-ssm-manager` version/commit.
* Sanitized logs or error output (make sure secrets, tokens, and internal hostnames are redacted).

### Suggesting Features & Improvements

Open an [issue](https://www.google.com/search?q=https://github.com/andikurnia/rust-ssm-manager/issues) explaining:

* The workflow or problem you want to solve.
* How you envision the behavior or UI/UX working.
* Any edge cases, security implications, or platform differences to consider.

### Submitting Pull Requests

* **Target `main`:** All pull requests must be opened against the **`main`** branch.
* **Branch cleanup:** Once a pull request is merged into `main`, the source/origin branch will be deleted to keep the repository clean. Always create a fresh branch from an updated `main` for subsequent work.
* **Keep PRs focused:** Scope each pull request to a single feature, fix, or refactor.
* **Format and lint before pushing:**
```bash
cargo fmt --check
cargo clippy --all-targets --all-features -- -D warnings

```


* **Run tests:** Verify existing tests pass and add tests for new functionality or bug fixes:
```bash
cargo test

```


* **Update documentation:** Update `README.md` or inline comments if your change adds or alters commands, configuration options, or setup steps.
* **Reference issues:** Mention related issues in your PR description (for example, `Closes #14`).

## Commit Guidelines

Use clear, concise commit messages following Conventional Commits where practical:

* `feat:` New functionality
* `fix:` Bug fixes
* `docs:` Documentation updates
* `refactor:` Code changes that neither fix bugs nor add features
* `test:` Adding or updating tests
* `chore:` Build, dependency, or repository maintenance

Example: `feat: add support for filtering managed SSM instances by tag`

## Security

Do not disclose security vulnerabilities in public issues. Report potential security concerns privately to the maintainer first so they can be addressed safely.

## Licensing & Contributions

**rust-ssm-manager** is licensed under the **Apache License 2.0** (`Copyright 2026 Andhika Kurniawanto`).

By submitting a pull request or other contribution to `rust-ssm-manager`, you agree that your contribution is licensed under the **Apache License 2.0** (per Section 5 of the license) and that you have the right to provide it under those terms.


### Quick GitHub Settings Tip
In your GitHub repository under **Settings → General → Pull Requests**, check **Automatically delete head branches** so GitHub automatically removes merged branches in your repo as soon as you merge a PR into `main`.
