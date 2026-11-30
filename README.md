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
and region, with hostname, IP, platform, ping status and last ping.

**Embedded terminal** — calls `StartSession`, runs `session-manager-plugin`
in a PTY, and streams the session into an xterm.js pane.

### Read-only by design

Nothing in the profile-inspection path writes to `~/.aws`. The only calls that
change state are `StartSession` / `TerminateSession`, and those affect a
session, not your configuration.

## Requirements

- Rust (edition 2024) and [pnpm](https://pnpm.io)
- The [Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html)
  — required to open a session. Probed on `$PATH` and at
  `/usr/local/sessionmanagerplugin/bin/session-manager-plugin`.
- An AWS credential source the SDK can resolve: static keys, SSO, assume-role,
  or `aws login`.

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

## IAM permissions

Listing and connecting need roughly:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "ssm:DescribeInstanceInformation",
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
    instances.rs         DescribeInstanceInformation
    session.rs           StartSession / TerminateSession, plugin discovery
  examples/probe.rs      headless debugging tool
```
