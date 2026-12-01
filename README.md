# SSM Manager

A desktop app for managing AWS Systems Manager sessions without the CLI.

It reads your local AWS configuration, tells you which profiles can actually
authenticate, lists the managed instances each profile can reach, and opens an
interactive shell on an instance — all from one window.

## What it does

**Profile inspector** — reads `~/.aws/config` and `~/.aws/credentials`
(honouring `AWS_CONFIG_FILE` / `AWS_SHARED_CREDENTIALS_FILE`), lists every
profile, classifies it, and reports whether it is ready to use:

| Kind | Credential source | Readiness check |
|---|---|---|
| `aws login` | `login_session` ARN | Cached token validity and expiry in `~/.aws/login/cache` |
| `SSO session` | `[sso-session ...]` block | Cached token for the start URL in `~/.aws/sso/cache` |
| `SSO` | inline `sso_start_url` | Same token cache |
| `assume role` | `role_arn` + `source_profile` / `credential_source` | Chain is well-formed and the source profile exists |
| `access keys` | `aws_access_key_id` + secret | Present |
| `incomplete` | — | Explains what is missing |

Each check ends with a concrete remediation, e.g.
`aws sso login --profile dev`.

**Instance browser** — `DescribeInstanceInformation` for the selected profile
and region, with the instance id and hostname combined, plus IP, name, platform,
ping status and EC2 tags. Instances arrive one window at a time via **Load
more**; search runs in the backend so results are complete regardless of how
much is loaded. A query that
is a literal `key=value` is handed to AWS as a `tag:` filter instead — two
calls rather than a full scan — and falls back to the scan when nothing
matches exactly, so a partial value like `Env=pro` still finds `Env=prod`.
Clicking a tag runs it as such a query.

**Embedded terminal** — calls `StartSession`, runs `session-manager-plugin`
in a PTY, and streams the session into an xterm.js pane. Every instance also
offers a **Terminal** button that hands the same session to your operating
system's default terminal instead, after confirming the exact command it will
run.

### Read-only by design

Nothing in the profile-inspection path writes to `~/.aws`. The only calls that
change state are `StartSession` / `TerminateSession`, and those affect a
session, not your configuration.

## Requirements

- Rust (edition 2024) and [pnpm](https://pnpm.io)
- The [Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html)
  — required to open a session. Probed on `$PATH` and at
  `/usr/local/sessionmanagerplugin/bin/session-manager-plugin`.
- The AWS CLI — only for the **Terminal** connect option, which runs
  `aws ssm start-session` in your default terminal. The in-app **Connect**
  button does not need it.
- An AWS credential source the SDK can resolve: static keys, SSO, assume-role,
  or `aws login`.

### Build dependencies

Beyond the AWS CLI and the Session Manager plugin, building from source needs
the toolchains and system libraries for each OS. The Tauri prerequisites are
upstream; the commands below are what CI installs.

**Linux (Debian / Ubuntu)**

```sh
sudo apt-get update
sudo apt-get install -y \
  build-essential curl wget file pkg-config libssl-dev \
  libwebkit2gtk-4.1-dev libgtk-3-dev libsoup-3.0-dev \
  libjavascriptcoregtk-4.1-dev libayatana-appindicator3-dev \
  librsvg2-dev patchelf
```

Install Rust with [rustup](https://rustup.rs). Building a `.rpm` also needs
`rpm`; building the Flatpak needs `flatpak` and `flatpak-builder`.

**Fedora / RHEL / Amazon Linux**

```sh
sudo dnf install -y \
  gcc gcc-c++ make curl wget file openssl-devel \
  webkit2gtk4.1-devel gtk3-devel libsoup3-devel \
  libappindicator-gtk3-devel librsvg2-devel patchelf
```

**Arch Linux**

```sh
sudo pacman -S --needed \
  base-devel curl wget file openssl \
  webkit2gtk-4.1 gtk3 libsoup3 libappindicator-gtk3 librsvg patchelf
```

**macOS**

```sh
xcode-select --install      # Xcode command line tools (the linker)
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

The macOS bundles are universal-friendly: build `--target aarch64-apple-darwin`
and `--target x86_64-apple-darwin` (see the release workflow). No extra
libraries are needed beyond the command line tools.

**Windows**

1. Install the **Visual Studio C++ Build Tools** (the "Desktop development with
   C++" workload) — the MSVC linker is required.
2. Install Rust from [rustup.rs](https://rustup.rs) (the `x86_64-pc-windows-msvc`
   toolchain is the default).
3. Install [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/)
   — already present on Windows 10/11; the Evergreen Bootstrapper covers older
   images.

Run the commands in a **Developer PowerShell for VS**. Building the MSI needs
the WiX toolset, which `cargo tauri build` downloads on first use.


## Logging in

**The app never signs you in.** It only reads what the AWS CLI already cached,
so authenticate with the CLI first, then press **Refresh** in the app.

To see what your profiles need and whether they are ready:

```sh
cargo run --manifest-path src-tauri/Cargo.toml --example probe
```

### `aws login` profiles (`login_session`)

```sh
aws --version                 # needs AWS CLI v2
aws login --profile default   # opens a browser
```

The session is cached in `~/.aws/login/cache` and carries a refresh token. When
it stops working, run the same command again.

### SSO profiles (`sso_session` or inline `sso_start_url`)

```sh
aws configure sso --profile dev   # first time only — registers the start URL
aws sso login --profile dev       # every time you need credentials
```

If the profile points at a `[sso-session ...]` block, log in with the session
name instead of the profile name:

```sh
aws sso login --sso-session corp
```

### Static access keys

```sh
aws configure --profile mykey
```

Paste the access key ID and secret. These do not expire, so there is nothing to
refresh later.

### Assume-role profiles

There is nothing to log into directly — the chain has to be sound.
`source_profile` must name a profile that exists and can authenticate itself,
or `credential_source` must be set. The app reports which link is broken.

### When it still will not work

- **The app says ready but a call fails.** Readiness checks whether a refresh
  token is *present*, not whether it is still valid, so it cannot know a
  refresh will be rejected. Run the login command again.
- **The profile is not listed.** Confirm it exists in `~/.aws/config` — profiles
  there need a `profile ` prefix — or in `~/.aws/credentials`.
- **Instances are empty.** The region picker defaults to the profile's own
  `region`; switch it if you are looking in the wrong one.

## Development

```sh
pnpm install
pnpm tauri dev        # app window
pnpm tauri build      # release bundle
```

Headless checks, no window needed:

```sh
cargo test --manifest-path src-tauri/Cargo.toml   # unit tests
cargo run --manifest-path src-tauri/Cargo.toml --example probe
cargo run --manifest-path src-tauri/Cargo.toml --example probe \
    -- --instances --profile dev --region eu-west-1
```

### Testing

Two suites, plus a typecheck:

```sh
pnpm typecheck        # TypeScript, app and e2e
pnpm test:rust        # cargo test — unit + integration
pnpm test:e2e         # Playwright against the real UI
pnpm test             # all three, in order
```

**Backend (Rust).** Unit tests live beside the code they cover. The integration
suite in `src-tauri/tests/aws_profiles.rs` drives the configuration layer
against a temporary directory instead of `~/.aws`, so every readiness branch
(login tokens, SSO caches, assume-role chains, logout) is exercised
deterministically and never touches your real credentials.

**Frontend (Playwright).** The e2e suite runs the actual React app in Chromium
with Tauri's IPC bridge stubbed (`e2e/support/mock-tauri.ts`), so it needs no
Rust build, no display server, and runs the same on Linux, macOS and Windows.
It covers the instance table, pagination, search, tag filtering, the login gate,
profile switching, sign-in, logout, the embedded terminal, and the
connect-command confirmation. First run needs the browser:

```sh
pnpm exec playwright install chromium
pnpm test:e2e          # or: pnpm test:e2e:ui
```

## Continuous integration

- **Tests** (`.github/workflows/tests.yml`) run on every push to `main` and on
  pull requests: Rust fmt + clippy + tests, then frontend typecheck, build and
  the Playwright suite.
- **Release** (`.github/workflows/release.yml`) runs only on a `v*.*.*` tag.

### Releasing a version

The tag is the single source of truth. On a tag push, CI stamps that version
into `package.json`, `tauri.conf.json`, `Cargo.toml` and `Cargo.lock`, builds
every platform, and uploads to a draft GitHub release. Nothing is pushed to
`main`.

```sh
git tag v0.2.0
git push origin v0.2.0
```

That produces:

| Platform | Artifacts |
|---|---|
| Linux x86_64 | `.deb`, `.rpm`, `.AppImage` |
| Linux x86_64 | `.flatpak` (built from `flatpak/com.andikurnia.ssmmanager.yml`) |
| Windows x86_64 | `.msi`, NSIS `.exe` |
| macOS arm64 | `.dmg`, `.app` |
| macOS x86_64 | `.dmg`, `.app` |

Prerelease tags (anything with a `-`, e.g. `v0.2.0-rc.1`) are marked as
prereleases. Review the draft and publish it when the artifacts look right.

**Flatpak notes.** The Flatpak is built from
`flatpak/com.andikurnia.ssmmanager.yml` on the GNOME runtime. Two sandbox
limits are worth knowing:

- The **Session Manager plugin is not bundled**, so **Connect** needs it
  installed outside the sandbox, or must be run from the `.deb`/`.rpm`/AppImage
  build instead.
- Opening an **external terminal** is not available inside the sandbox; the
  embedded **Connect** terminal is the supported path.

The Flatpak has read/write access to `~/.aws` (scoped to that directory) so
**Log out** can delete cached tokens, exactly as `aws sso logout` does.

## IAM permissions

Listing and connecting need roughly:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["ssm:DescribeInstanceInformation", "ec2:DescribeTags"],
      "Resource": "*"
    },
    {
      "Effect": "Allow",
      "Action": ["ssm:StartSession"],
      "Resource": [
        "arn:aws:ec2:REGION:ACCOUNT:instance/i-INSTANCE",
        "arn:aws:ssm:REGION:ACCOUNT:document/SSM-SessionManagerRunShell"
      ]
    },
    {
      "Effect": "Allow",
      "Action": [
        "ssm:TerminateSession",
        "ssm:ResumeSession",
        "ssmmessages:OpenDataChannel"
      ],
      "Resource": "arn:aws:ssm:*:*:session/*"
    }
  ]
}
```

Add `kms:GenerateDataKey` if your account encrypts session data with KMS.
Sessions are terminated on close; AWS recommends terminating explicitly rather
than letting them linger as Active.

## How it is built

- **Tauri 2** shell, **React 19 + Vite + Tailwind 4 / daisyUI 5** frontend.
- **`aws-config` + `aws-sdk-ssm`** for credentials and API calls.
  `aws-config` enables the non-default `credentials-login` feature, which is
  what resolves `login_session` (`aws login`) profiles; SSO token refresh and
  assume-role chaining come from the SDK.
- **`aws-sdk-ec2`** supplies tags: `DescribeInstanceInformation` returns none,
  and `DescribeTags` is the only call that returns them for many instances at
  once. It is the largest AWS SDK crate, so the first build is noticeably
  slower. Tag lookup is best-effort — a missing `ec2:DescribeTags` permission
  leaves the column empty rather than failing the list.
- **`portable-pty`** hosts the plugin. A real TTY is mandatory: without one the
  plugin falls back to a fixed 300x100 terminal on Unix and gets no keyboard
  input at all on Windows.
- PTY output is streamed to the frontend as raw bytes over a Tauri `Channel`
  (not events), read on a dedicated thread.
- The plugin is invoked directly — the app calls `StartSession` itself and
  passes the response and request JSON to
  `session-manager-plugin <response> <region> StartSession <profile> <request> <endpoint>`,
  which is what the AWS CLI does.

### Layout

```
src/                     React frontend
  App.tsx                profile list, detail, instance table, terminal overlay
  api.ts                 typed invoke() wrappers
  components/Terminal.tsx  xterm.js pane
src-tauri/src/
  lib.rs                 Tauri commands
  pty.rs                 PTY session registry and lifecycle
  aws/
    profiles.rs          INI parser, classification, readiness checks
    client.rs            SDK loading, region precedence, error mapping
    instances.rs         DescribeInstanceInformation, search, EC2 tags
    session.rs           StartSession / TerminateSession, plugin discovery
  examples/probe.rs      headless debugging tool
src-tauri/tests/         integration tests (temporary AWS home)
e2e/                     Playwright specs and the Tauri IPC mock
  support/mock-tauri.ts  browser-side stand-in for the IPC bridge
  support/fixtures.ts    profile, check and instance scenarios
scripts/set-version.mjs  stamps a release tag into every manifest
flatpak/                 Flatpak manifest, desktop entry, metainfo
.github/workflows/       tests.yml (main) and release.yml (tags)
```

## Support

SSM Manager is free and open source. If it saves you a terminal tab, you can
support its development through PayPal.

<a href="https://paypal.me/andikurnia">
  <img src="docs/assets/paypal-donate.png" alt="Donate with PayPal" height="47" />
</a>
