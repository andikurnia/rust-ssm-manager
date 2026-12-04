# Security policy and hardening checklist

## Reporting a vulnerability

Do not open a public issue for a security problem. Use GitHub's private
vulnerability reporting on this repository (Security, then Advisories) if it is
enabled; if it is not, open a minimal public issue asking for a private channel
and leave the details out. Include the app version, the operating system, the
package format, and the steps to reproduce. Keep credentials, account IDs,
ARNs, and session tokens out of the report; the app never needs them to explain
a bug.

Supported versions: the latest published release. Older releases are rebuilt
only when a security fix is backported, so upgrade before reporting.

## About this review

Static review of the app at commit `b2f127c` (2026-12-04). This is a code and
configuration review, not a penetration test: nothing below was exercised
against a live AWS account, and no dynamic analysis or fuzzing was run. Every
finding cites the file and line it comes from so it can be re-checked.

Use the checklists by priority. Tick an item only when its acceptance criterion
is true in the files and the verification command passes. The P0 items were
implemented after the review in the same session; each checked item records what
was and was not verified. The findings table marks the status after that pass,
and fixed rows point at the new code.

## 1. What this app is trusted with

| Asset | Where it lives | Why it matters |
|---|---|---|
| AWS credentials and cached SSO/login tokens | `~/.aws` (read, and deleted on Log out) | Anyone who reaches them can act as the user in AWS |
| SSM session tokens | Memory, then `session-manager-plugin` argv | Grants access to a shell on a managed node |
| Ability to run host programs | `aws`, `session-manager-plugin`, terminal emulators, `xdg-open` | Runs with the user's full privileges |
| AWS API capability | Rust SDK calls made with the selected profile | Lists the fleet, opens and terminates sessions |

**Trust boundary:** the webview is the security principal. All 18 Tauri
commands in `src-tauri/src/lib.rs:127-146` are reachable from any script that
runs in the main window. There is no per-command authentication and no
separation between read-only and mutating calls. A successful XSS, a malicious
frontend dependency, or devtools access in a release build is therefore
equivalent to full control of the app's AWS capability.

**Trusted input:** `~/.aws/config` and `~/.aws/credentials` are treated as
user-owned. Note that AWS semantics make this powerful: a `credential_process`
entry makes the SDK execute that command when the profile is used, and a
profile name is interpolated into sign-in commands (guarded by
`profiles::shell_safe`, `src-tauri/src/aws/profiles.rs:666-671`).

## 2. What is already sound

These are deliberate controls and should not be weakened:

- URL hand-off is host-allowlisted and refuses every non-HTTPS scheme
  (`src-tauri/src/launch.rs:19-44`, tests at `:152-177`).
- Sign-in commands are rebuilt from configuration, never accepted from the
  caller, and split into argv without a shell
  (`src-tauri/src/pty.rs:147-175`, `src-tauri/src/aws/profiles.rs:677-686`).
- Every token that reaches a shell string is checked by `shell_safe`
  (`src-tauri/src/aws/session.rs:151-163`).
- `~/.aws` is read-only apart from deleting matching cache files on Log out;
  no token is written, copied, or logged (`src-tauri/src/aws/profiles.rs:1-4`).
- No `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `new Function` in the
  app or the landing page. All instance, tag, profile, and error text is
  rendered as React text.
- No secret is persisted in the webview: `localStorage` holds only theme and
  language (`src/App.tsx:208`, `src/main.tsx:15`, `src/i18n.tsx:86`).
- The AWS SDK runs in Rust, not in the webview. No HTTP, shell, or filesystem
  Tauri plugin is installed; the capability file grants only `core:default`
  (`src-tauri/capabilities/default.json:6`).
- Releases are created as drafts and published by a human
  (`.github/workflows/release.yml`), which is the right default.
- No auto-updater is configured, so there is no remote-code-execution update
  channel to secure.

## 3. Findings

Severity is the impact if the issue is reached, not a claim that it is
currently exploitable. Status records the state after the P0 pass.

| ID | Severity | Status | Finding | Evidence |
|---|---|---|---|---|
| S-01 | High | Fixed | No Content Security Policy. The webview ran with no script, style, or connect restrictions. | `src-tauri/tauri.conf.json:22-26` |
| S-02 | High (latent) | Fixed, Windows run pending | On Windows the allowlisted URL was passed through `cmd /C start`, and only the scheme and host were validated. A URL whose path or query contained `&`, `\|`, `^` and similar was interpreted by `cmd`. | `src-tauri/src/launch.rs:36-62`, `src-tauri/src/launch.rs:84-100` |
| S-03 | High | Fixed, CI run pending | The release workflow interpolated the `workflow_dispatch` input directly into a shell script, before validation. A crafted tag could run arbitrary commands in a job holding `contents: write`. | `.github/workflows/release.yml:44-60` |
| S-04 | Medium | Fixed, CI run pending | Release artifacts were unsigned and unhashed. Checksums and a provenance attestation now exist; Authenticode and notarization are still missing. | `.github/workflows/release.yml:228-289` |
| S-05 | Medium | Open | IPC inputs are not validated at the Rust boundary. `start_session`, `list_instances`, and `search_instances` accept arbitrary `profile`, `region`, and `target`. `region` is interpolated into the plugin endpoint (`https://ssm.{region}.amazonaws.com`), so a crafted value can point the plugin's API calls at another host. Only shell-bound commands validate today. | `src-tauri/src/lib.rs:75-98`, `src-tauri/src/pty.rs:99-140`, `src-tauri/src/aws/session.rs:141-143` |
| S-06 | Medium (accepted) | Accepted | The SSM session token is passed to `session-manager-plugin` on argv, so it is readable through the process list by other local users until the session starts. The plugin contract requires argv; the AWS CLI does the same. | `src-tauri/src/aws/session.rs:73-107`, `src-tauri/src/pty.rs:112-118` |
| S-07 | Medium | Open | CI supply chain: every action is pinned to a floating tag (`@v4`, `@stable`, `@v0`), and there is no dependency vulnerability or license scan (`cargo audit`/`cargo deny`, `pnpm audit`, Dependabot). A compromised action tag runs with `contents: write` in the release job. | `.github/workflows/tests.yml:26-89`, `.github/workflows/release.yml:36-164` |
| S-08 | Medium | Open | The Flatpak build downloads and executes `https://sh.rustup.rs` without a pinned version or checksum. A compromised upstream or network path injects code into the shipped binary. | `flatpak/com.andikurnia.ssmmanager.yml:67` |
| S-09 | Medium | Open | The URL allowlist trusts the whole `s3.amazonaws.com` host, so any bucket and object can be opened. The app only needs the Session Manager plugin download paths. | `src-tauri/src/launch.rs:37-41` |
| S-10 | Low | Open | The app reads `~/.aws/credentials` without checking its mode. Static keys in a group- or world-readable file are used silently. | `src-tauri/src/aws/profiles.rs:116-146`, `:183-187` |
| S-11 | Low | Open | `core:default` is broader than the app uses. The webview calls only `invoke`, `Channel`, and `listen`, so `core:event:default` is the only capability family needed. | `src-tauri/capabilities/default.json:6` |
| S-12 | Low | Open | Host tools are resolved from `PATH` and executed: `aws --version` runs automatically when the login page loads, and terminal candidates are spawned from `PATH`. A poisoned or user-writable earlier entry runs with the user's privileges. | `src-tauri/src/aws/deps.rs:104-169`, `src-tauri/src/launch.rs:91-115` |
| S-13 | Low (accepted) | Accepted | The JWT payload is decoded without signature verification. It is only used for local display and cache-file matching, but a forged cache file can misreport readiness. | `src-tauri/src/aws/profiles.rs:842-849` |
| S-14 | Low | Open | The PTY registry has no cap. A script in the webview can open sessions until AWS quota or local resources run out. | `src-tauri/src/pty.rs:37-92` |
| S-15 | Low | Open | There is no `LICENSE` (Apache-2.0 is already planned for the Snap Store), expected for a distributed desktop app. This file now covers disclosure. | repository root |
| S-16 | Info | Open | AWS error detail (account IDs, role and ARN names) is shown in the UI. It stays on the device but travels into screenshots and support reports. | `src-tauri/src/aws/client.rs:50-97`, `src/App.tsx:842-861` |
| S-17 | Info | Accepted | There is no update channel, so security fixes require a manual download. This is safe today; if an updater is added it must verify signed manifests. | `src-tauri/tauri.conf.json` |
| S-18 | Info | Open | The planned Snap uses classic confinement, which removes the sandbox. This is justified by host `~/.aws`, CLI, plugin, and terminal access, but it should stay documented for users and reviewers. | `AGENTS.md` §7 |
| S-19 | Info | Open | The landing page renders release asset URLs returned by the GitHub API as `href` values. GitHub is trusted, but the scheme and host are not re-checked before rendering. | `landing/src/App.tsx:120-166` |
| S-20 | Info | Open | `isAuthError` is a broad regex over error text. A non-auth failure worded like one of its patterns can force the login page (availability, not confidentiality). | `src/api.ts:196-200` |

## 4. Checklist

### P0: before the next public release

- [x] **S-01 Add a strict CSP and the other Tauri webview hardening flags.**
  - Shipped in `src-tauri/tauri.conf.json:22-26`: the production `csp` above, a
    `devCsp` that adds Vite's inline script and HMR websocket, and
    `app.withGlobalTauri: false`.
  - `freezePrototype` is deliberately **not** enabled. With it on, a debug
    build loaded to a blank window under WebKitGTK; with it off and the same
    CSP on, the login page rendered. Re-test before enabling it.
  - Release builds carry no devtools because `tauri` in
    `src-tauri/Cargo.toml:19` does not enable the `devtools` feature. Keep that
    rather than setting `"devtools": false`, which would also remove devtools
    from debug builds.
  - Verified: `pnpm tauri build --debug --no-bundle`; the production-CSP window
    and the same build with the CSP removed produced byte-identical
    screenshots of the login page under Xvfb, so the policy blocked nothing
    the page needs. `pnpm tauri dev` under Xvfb also rendered with `devCsp`.
    `pnpm test` is green.
  - Still to verify on a real desktop: sign-in, terminal output, theme switch,
    and clipboard under the CSP. The e2e mock does not exercise the webview
    policy. `style-src 'unsafe-inline'` is required by React inline styles and
    xterm; `'unsafe-eval'` is not present.
  - Why: this is the one control that limits what S-02, S-05, and S-14 can do
    after a renderer compromise.

- [x] **S-02 Replace the Windows browser hand-off with a non-shell launch.**
  - Shipped: `src-tauri/src/launch.rs:84-100` uses
    `rundll32.exe url.dll,FileProtocolHandler <url>`, which reaches
    `ShellExecute` without `cmd` parsing the URL.
  - `is_allowed_url` (`launch.rs:36-62`) now accepts only RFC 3986 characters
    and caps the length. Quotes, pipes, carets, backticks, backslashes,
    whitespace, and control characters never reach the opener; `&` is ordinary
    query data with no shell to interpret it.
  - Verified: unit tests cover `"`, `|`, `^`, backtick, newline, space,
    backslash, and an over-long URL; `pnpm test:rust` green. Not exercised on
    Windows hardware in this session, so the cfg-gated branch still needs a
    Windows smoke test that opens a real allowlisted URL.
  - Why: `cmd /C start` would parse the URL as shell text.

- [x] **S-03 Pass the dispatch tag through `env`, never through `run:` text.**
  - Shipped in `.github/workflows/release.yml`: the dispatch tag and ref reach
    the shell as `INPUT_TAG` / `REF_NAME`; the stamp steps, the macOS target
    selection, and the Flatpak build all take their values from `env`.
  - Verified: a YAML parse finds no `${{ ... }}` inside any `run:` block in
    `release.yml` or `tests.yml`, and the validation snippet rejects
    `tag='"; echo pwned; #'` without executing it. The workflow itself has not
    run since the change; the next tag or dispatch is the live check.
  - Why: this was the only confirmed command-injection path in the repo.

- [x] **S-04 Make releases verifiable.**
  - Shipped: a `checksums` job runs after `build` and `flatpak`, downloads the
    draft assets, writes `SHA256SUMS`, attests them with
    `actions/attest-build-provenance@v2` (`id-token: write`,
    `attestations: write`), uploads the manifest, and appends a "Verifying
    downloads" section to the release notes.
  - The notes state that Windows and macOS bundles are not code-signed yet, so
    the checksum and attestation are the integrity check for those files.
    Authenticode and notarization remain follow-ups.
  - Verified: the workflow parses as YAML and the checksum command was run
    locally on a scratch directory. The job itself cannot run outside GitHub
    Actions; the first release after this change is its live test.
  - Why: the app holds AWS credentials, so download integrity is part of the
    security model, not a packaging nicety.

### P1: next hardening pass

- [ ] **S-05 Validate every IPC input in Rust, next to the command.**
  - Add one shared validator module, for example `src-tauri/src/validate.rs`:
    - `region`: conservative pattern such as `^[a-z]{2}(-[a-z]+)+-[0-9]+$`,
      bounded length.
    - `target`: `^(i|mi)-[0-9a-f]{8,17}$` (EC2 and managed-instance ids;
      adjust to the targets the app actually supports and reject everything
      else).
    - `profile`: must exist in `profiles::list()` before it is used.
    - `cursor`: bounded length, opaque.
    - `limit`: already clamped, keep the clamp.
  - Apply in `start_session`, `list_instances`, `search_instances`,
    `list_regions`, `connect_command`, and `open_connect_terminal`.
  - Acceptance: unit tests reject a region containing `/`, `@`, `:`, or a
    newline, and an unknown profile; `session::endpoint_url` is only ever
    reached with a validated region.
  - Why: `region` reaches `https://ssm.{region}.amazonaws.com`, and the plugin
    uses that endpoint for token-bearing API calls.

- [ ] **S-06 Decide and document the argv token exposure.**
  - Add a note in `SECURITY.md` and the README's security section: the session
    token is visible in the plugin process arguments to other local users
    until the session starts, because the plugin contract requires argv.
  - If the host distro supports it, document `/proc` hardening (`hidepid`) as a
    deployment option. Do not invent a workaround that breaks the plugin.
  - Acceptance: the residual risk is written down and linked from the threat
    model above.

- [ ] **S-07 Pin CI dependencies and scan them.**
  - Pin every action to a full commit SHA (`actions/checkout`, `setup-node`,
    `pnpm/action-setup`, `dtolnay/rust-toolchain`, `Swatinem/rust-cache`,
    `tauri-apps/tauri-action`, `upload-artifact`) with the tag in a comment.
  - Add `cargo deny check advisories bans licenses sources` (or `cargo audit`)
    to the Rust job, and `pnpm audit --prod` to the frontend job.
  - Add `.github/dependabot.yml` for `cargo`, `npm`, and `github-actions`.
  - Scope `permissions:` per job: `contents: read` at workflow level,
    `contents: write` only on the jobs that create or upload the release, and
    `id-token: write` only where attestation needs it.
  - Acceptance: CI fails on a known vulnerable dependency and on a yanked
    crate; no action reference uses a mutable tag in the release workflow.

- [ ] **S-08 Pin the Flatpak Rust installer.**
  - Replace the floating `sh.rustup.rs` with a pinned `rustup-init` version and
    a SHA-256 check, or use a runtime/SDK that ships the required rustc.
  - Acceptance: a changed upstream installer fails the build instead of
    silently running new code; the manifest records the expected hash.

- [ ] **S-09 Narrow the URL allowlist.**
  - Prefer an exact-URL table for the download links (the same constants the
    login page uses), or allow `s3.amazonaws.com` only under
    `/session-manager-plugin/downloads/`.
  - Keep the existing tests that refuse other hosts and schemes, and add one
    for `https://s3.amazonaws.com/evil-bucket/payload`.
  - Acceptance: only the paths the app actually offers can be opened.

- [ ] **S-10 Warn when credential files are group- or world-readable.**
  - On Unix, check `metadata.permissions().mode() & 0o077` for the credentials
    file (and optionally the `~/.aws` directory). Surface a localized note in
    the readiness card; do not refuse to run.
  - Add `file.permissions` evidence to `AwsEnv` or `ProfileCheck`.
  - Acceptance: a temporary `0600` file produces no note; a `0644` file
    produces one; the test uses the existing sandbox in
    `src-tauri/tests/aws_profiles.rs`.

- [ ] **S-11 Reduce the capability to what the webview uses.**
  - Replace `core:default` with `core:event:default` (for `listen`) and add
    only the families that a real launch proves it needs.
  - Acceptance: sign-in output, terminal output, the `ssm-session-ended` event,
    theme/language persistence, and clipboard copy all still work; `pnpm test`
    and a manual `pnpm tauri dev` run are green.

### P2: backlog

- [ ] **S-12 Harden `PATH` execution.**
  - Skip candidates in world-writable directories and binaries not owned by
    the user or root on Unix; prefer fixed install locations for `aws` and
    terminal emulators; only run `aws --version` after the login page is shown
    (already the case) or on explicit user action.
  - Acceptance: a fake `aws` in a world-writable directory is not executed;
    the real install and a Homebrew/Nix layout still work.
- [ ] **S-13 Keep JWT use display-only.** Add a comment and a test that no
  authorization decision depends on `jwt_claims`; treat its result as
  untrusted text.
- [ ] **S-14 Cap concurrent PTY sessions.** Reject beyond a small limit (for
  example 8) with a localized error, and keep the existing teardown path.
- [ ] **S-15 Add `LICENSE` and link this file.** Add the Apache-2.0 text and
  link `SECURITY.md` from the README's contributing or support section.
- [ ] **S-16 Redact before sharing.** If a "copy diagnostics" action is added,
  strip account IDs, ARNs, IPs, and tokens by default; keep the on-screen
  detail but make the copy path safe for support tickets.
- [ ] **S-17 Keep the update story explicit.** If an updater is added, it must
  use Tauri's signed update manifests with a release key, and the key must not
  live in the repository. Until then, document that updates are manual.

### P3: verify and keep

- [ ] **S-18 Document Snap classic confinement** in the store listing and the
  README, including why strict confinement cannot work.
- [ ] **S-19 Validate release asset URLs in the landing page** against
  `https://github.com/` and `https://objects.githubusercontent.com/` before
  rendering them as `href`.
- [ ] **S-20 Re-check `isAuthError`** against the new error strings after S-05;
  prefer matching stable error codes over prose where possible.
- [ ] **Keep the positive controls:** no `dangerouslySetInnerHTML`, no
  `withGlobalTauri`, no `shell`/`http`/`fs` plugins, no remote content in the
  webview, no token in `localStorage`, and no OSC 52 or link handling in xterm.

## 5. Verification

Minimum for a security change:

```sh
pnpm typecheck
pnpm test:rust
pnpm test:e2e
cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
```

Additional checks once the relevant item lands:

```sh
# S-07
(cd src-tauri && cargo deny check advisories bans licenses sources)
pnpm audit --prod

# S-01 / S-11 need a real webview, not the chromium e2e mock
pnpm tauri dev            # exercise sign-in, terminal, theme, clipboard
pnpm tauri build          # then launch the bundle and check the console

# S-04
sha256sum -c SHA256SUMS
gh attestation verify <bundle> --repo andikurnia/rust-ssm-manager
```

## 6. Suggested order

Done: S-03, S-01, S-02, S-04 (the P0 set). Remaining:

1. S-05 and S-11 (validation and least privilege).
2. S-07 and S-08 (supply chain).
3. S-09, S-10, S-15 (smaller controls and documentation).
4. S-06, S-12 through S-20 (documented residuals and backlog).

## 7. Out of scope

- Live AWS IAM policy review. The app's capability is whatever the selected
  profile can do, and least privilege belongs in the account, not the app.
- `~/.aws` content validation beyond what this app reads. A malicious
  `credential_process` is the user's own configuration.
- The landing page as an attack surface for the desktop app; it is a separate
  origin with no credentials and no IPC. S-19 is phishing hygiene for that
  page, not a route into the app.
