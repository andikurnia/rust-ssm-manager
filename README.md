# SSM Manager

A desktop app for managing AWS Systems Manager sessions without the CLI.

It reads your local AWS configuration, tells you which profiles can actually
authenticate, lists the managed instances each profile can reach, and opens an
interactive shell on an instance — all from one window. The interface ships in
English, Japanese, and Simplified Chinese, with a graphite dark and a warm
paper light skin.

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
`aws sso login --profile dev`. When there is a command to run, the same page
offers it as a **Sign in** button.

**Instance browser** — `DescribeInstanceInformation` for the selected profile
and region, one row per managed node: the promoted EC2 `Name` tag, instance id
and hostname, private IP, platform, a status chip with its last ping time, and
the node's EC2 tags. Instances arrive one window at a time via **Load more**;
search runs in the backend so results are complete regardless of how much is
loaded. Every whitespace-separated term must match, across id, hostname, IP,
platform and tags; when nothing matches strictly, a subsequence pass runs, so
`web01` still finds `web-server-01`. A query that is a literal `key=value` is
handed to AWS as a `tag:` filter instead — two calls rather than a full scan —
and falls back to the scan when nothing matches exactly, so a partial value
like `Env=pro` still finds `Env=prod`. Clicking a tag runs it as such a query.

**Embedded terminal** — calls `StartSession`, runs `session-manager-plugin`
in a PTY, and streams the session into an xterm.js pane. Every instance also
offers a **Terminal** button that hands the same session to your operating
system's default terminal instead, after confirming the exact command it will
run. Closing an in-app session terminates it server-side.

**In-app sign-in** — the login view turns a profile's remediation into a
**Sign in** button. The command runs in the same embedded terminal, so a
browser-based SSO or `aws login` flow stays visible, and the profile is checked
again when the command exits. A failure stays on screen until you close it.

**Dependency check** — the login view scans `$PATH` and the installers'
default locations for the AWS CLI and the Session Manager plugin, reports their
versions, and reads `/etc/os-release` on Linux. Install steps and direct
downloads target the detected OS, architecture and distribution family
(Debian vs RPM), and collapse once both tools are present. Every download and
docs link waits for a confirmation that names the exact URL it opens.

**Appearance and language** — the app ships a graphite dark skin and a warm
paper light skin; the pick is stored and restored. English, Japanese, and
Simplified Chinese ship everywhere, defaulting to the OS locale (read through
`sys-locale` on each platform) and persisted after a manual switch. Readiness
headlines, notes and sign-in steps are localized in Rust; raw AWS error text
stays English.

### What writes to disk

Profile inspection itself is read-only. Three actions change state:

- **Sign in** runs the AWS CLI command (`aws sso login`, `aws login`, …), which
  writes the same token caches the CLI would.
- **Log out** deletes the profile's cached SSO or `aws login` tokens — the same
  effect as `aws sso logout`, behind a confirmation.
- **Connect** calls `StartSession` and terminates the session on close.

Nothing edits `~/.aws/config` or `~/.aws/credentials`.

## Requirements

- Rust (edition 2024) and [pnpm](https://pnpm.io)
- The [Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html)
  — required to open a session. Probed on `$PATH` and at
  `/usr/local/sessionmanagerplugin/bin/session-manager-plugin`.
- The AWS CLI — used for in-app **Sign in** and for the **Terminal** connect
  option, which runs `aws ssm start-session` in your default terminal. The
  in-app **Connect** button does not need it.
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

The release builds `--target aarch64-apple-darwin` (Apple Silicon; see the
release workflow). Intel Macs can still build locally with
`--target x86_64-apple-darwin`. No extra libraries are needed beyond the
command line tools.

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

Credentials always come from the AWS CLI's own caches. You can sign in from a
terminal with the commands below, or press **Sign in** on the not-ready page
and watch the same command run inside the app. If you signed in elsewhere,
press **Refresh** in the app.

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

### Landing page

The GitHub Pages site lives in `landing/` (React 18, Remotion, three.js,
Tailwind 4 / daisyUI 5) and builds into `docs/`, which is committed because
Pages serves it from the branch:

```sh
pnpm --dir landing install
pnpm --dir landing run dev
pnpm --dir landing run build   # writes docs/
```

`docs/assets` also holds the product screenshots the page uses, so the build
does not empty the output directory.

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
profile switching, sign-in, logout, the embedded terminal, the connect-command
confirmation, URL-open confirmations, the credential-refusal popup, the
readiness tooltip, the login window fit, the dependency card's distro
detection, and theme and language persistence. First run needs the browser:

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
| Linux arm64 | `.deb`, `.rpm`, `.AppImage` |
| Windows x86_64 | `.msi`, NSIS `.exe` |
| Windows arm64 | `.msi`, NSIS `.exe` |
| macOS arm64 (Apple Silicon) | `.dmg`, `.app` |

The release also carries `SHA256SUMS` and a build provenance attestation, and
the draft notes show how to check a download:

```sh
sha256sum -c SHA256SUMS
gh attestation verify <file> --repo andikurnia/rust-ssm-manager
```

Windows and macOS bundles are not code-signed yet, so the checksum and
attestation are the integrity check for those files.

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
- **`sys-locale`** supplies the OS language before the first paint. Both
  frontends use hand-written typed dictionaries (`en.ts` is the key source;
  `ja.ts` and `zh.ts` are typed against it), and the Rust readiness messages
  keep all three languages in one table so a missing string is a compile
  error.
- The theme switch uses the View Transitions API for its circular reveal, with
  an instant swap when the API is absent or reduced motion is preferred.

### Layout

```
src/                     React frontend
  App.tsx                profile list, detail, instance table, terminal overlay
  api.ts                 typed invoke() wrappers
  i18n.tsx               language context, typed dictionaries, formatting
  locales/en.ts, ja.ts   every UI string, side by side
  components/
    Chrome.tsx           icons, profile menu, shared helpers
    LoginPage.tsx        not-ready screen, sign-in, dependency card
    Terminal.tsx         xterm.js pane
src-tauri/src/
  lib.rs                 Tauri commands
  launch.rs              allowlisted URL opening and external terminal
  pty.rs                 PTY session registry and lifecycle
  aws/
    profiles.rs          INI parser, classification, readiness checks, logout
    client.rs            SDK loading, region precedence, error mapping
    deps.rs              AWS CLI / plugin detection, /etc/os-release
    i18n.rs              readiness prose in English, Japanese, and Chinese
    instances.rs         DescribeInstanceInformation, search, EC2 tags
    session.rs           StartSession / TerminateSession, plugin discovery
  examples/probe.rs      headless debugging tool
src-tauri/tests/         integration tests (temporary AWS home)
e2e/                     Playwright specs and the Tauri IPC mock
  support/mock-tauri.ts  browser-side stand-in for the IPC bridge
  support/fixtures.ts    profile, check and instance scenarios
landing/                 GitHub Pages source (Remotion, three.js, i18n)
docs/                    built landing page served by GitHub Pages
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
