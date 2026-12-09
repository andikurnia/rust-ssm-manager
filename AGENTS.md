# AGENTS.md

Working document for agents operating in this repository. Read this first;
update it whenever the development stage changes (see §7). User-facing prose
lives in README.md; visual constraints live in `.commandcode/design/`.

## 1. Project overview

**SSM Manager** — a single-window desktop app for opening AWS SSM sessions
(Tauri 2). Register: product UI ("signal desk": graphite instrument console,
hairline rules, one amber signal color; direction documented in
`.commandcode/design/design-system.md`).

| Layer | Stack |
|---|---|
| App frontend | React 19 + TypeScript, Tailwind 4 / daisyUI 5, xterm.js |
| App backend | Rust (`src-tauri/`), AWS SDK, PTY sessions |
| i18n | English, Japanese, Simplified Chinese — typed locale dictionaries (app and landing) |
| Landing page | React 18 + Remotion + three.js in `landing/`, builds into committed `docs/` (GitHub Pages) |
| Packaging | deb / rpm / AppImage / Flatpak today; Snap Store planned (§7) |

Package manager is pinned: `packageManager: pnpm@12.15.0` (corepack). CI uses
Node 22.

## 2. Commands

### App

```sh
pnpm install
pnpm tauri dev          # app window (vite dev server on :1420)
pnpm build              # tsc && vite build (frontend only)
pnpm typecheck          # tsc --noEmit AND tsc --noEmit -p tsconfig.e2e.json
pnpm test:rust          # cargo test --manifest-path src-tauri/Cargo.toml
pnpm test:e2e           # playwright test (chromium, IPC mocked)
pnpm test:e2e:ui        # playwright test --ui
pnpm test               # typecheck && test:rust && test:e2e — the full gate
```

Rust extras (also enforced in CI):

```sh
cargo fmt  --manifest-path src-tauri/Cargo.toml --all -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo run --manifest-path src-tauri/Cargo.toml --example probe   # headless debugging
```

### Landing page

```sh
pnpm --dir landing install
pnpm --dir landing run dev
pnpm --dir landing run build   # tsc --noEmit && vite build → ../docs
```

The build writes `docs/` with `emptyOutDir: false` (screenshots live there).
**A landing change ships only when `docs/` is rebuilt and committed in the
same commit.** The landing hero fetches the latest release tag from the
GitHub API at load; its fallback version is injected by Vite `define`
(`__FALLBACK_VERSION__`, sourced from the root `package.json`).

### Version stamping

```sh
node scripts/set-version.mjs vX.Y.Z
```

The release tag is the single source of truth. The script stamps
`package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and the
`ssm-manager` entry in `src-tauri/Cargo.lock` (tolerates CRLF checkouts).
CI calls it in every release job.

## 3. Architecture

### Frontend state machine (`src/App.tsx`)

- Auth gate: `profile && check.ready && !authFailed` → app shell, else
  `LoginPage`. `authFailed` (an SDK refusal from `isAuthError`) outranks the
  readiness cache and holds the gate closed until sign-in or refresh proves
  the credentials work.
- Full-screen overlays sit above the gate: session terminal, sign-in
  terminal, and the connect confirmation dialog (which resolves its command
  via `connect_command` before showing what will run).
- Token expiry is watched: when it passes, the profile is re-checked, so a
  session that dies in the background lands on the login page.
- Theme (`ssm-theme` localStorage) and language (`ssm-lang`) persist across
  launches; both have `aria-pressed` switchers in the rail.

### IPC contract

`src/api.ts` holds typed `invoke` wrappers for all but one Tauri command
(`system_locale` is read directly in `src/main.tsx`): `aws_env`,
`list_profiles`, `check_profile`, `logout_profile`, `dependency_info`,
`open_url`, `effective_region`, `list_regions`, `list_instances`,
`search_instances`, `run_sign_in`, `connect_command`,
`open_connect_terminal`, `start_session`, `pty_write`, `pty_resize`,
`pty_kill`.

Adding a command = `#[tauri::command]` in Rust + `generate_handler!`
registration in `src-tauri/src/lib.rs` + a typed wrapper in `src/api.ts`.
Streamed output uses Tauri `Channel`s (see `run_sign_in`, `start_session`).

### Rust modules (`src-tauri/src/`)

- `lib.rs` — Tauri command surface and setup.
- `aws/profiles.rs` — INI parser, profile classification, readiness checks,
  logout, `launch_command` construction.
- `aws/client.rs` — SDK loading, region precedence, error mapping (auth
  errors are recognized here and routed to the gate).
- `aws/regions.rs` — region discovery for the picker: EC2 `DescribeRegions`
  (account-enabled regions), falling back to the global-infrastructure public
  parameters, then to the frontend's bundled list.
- `aws/deps.rs` — AWS CLI / Session Manager plugin detection (`$PATH` first,
  then installer defaults; a GUI-launched app misses the shell PATH) and
  `/etc/os-release` distro detection.
- `aws/instances.rs` — DescribeInstanceInformation, server-side search, EC2
  tags and public IPs. `aws/session.rs` — StartSession / TerminateSession, plugin
  discovery. `aws/i18n.rs` — readiness prose in English and Japanese.
- `pty.rs` — PTY session registry and lifecycle (sign-in commands and
  `session-manager-plugin` both run here).
- `launch.rs` — allowlisted `open_url` and host terminal hand-off
  (`x-terminal-emulator`, `gnome-terminal`, … discovered on PATH; `xdg-open`
  on Linux).
- `examples/probe.rs` — headless debugging tool; `tests/` — integration
  tests that run against a temporary AWS home.

### Host dependencies (matters for packaging)

The app expects on the **host**: AWS CLI and Session Manager plugin on PATH
(or installer defaults), `~/.aws` config and token cache, a terminal
emulator, and `libwebkit2gtk-4.1` (same requirement as the .deb). This is
why the Snap Store plan (§7) chooses classic confinement.

### i18n

- `src/locales/en.ts` is the source of truth; `MsgKey` is derived from it.
  `ja.ts` and `zh.ts` are typed `Record<MsgKey, string>` — a missing
  translation fails the build. Same pattern in `landing/src/locales/`.
- Interpolation is `{{name}}`. Variables that must render as React nodes use
  `MARK` (a NUL character) plus `withNodes` (see `src/i18n.tsx`).
- Rust-side prose (readiness notes) is translated in `aws/i18n.rs` — one
  `Message` struct carries en/ja/zh together — and the frontend localizes
  embedded UTC timestamps with `localizeNotes`.

## 4. Conventions

- **Copy**: every user-visible string goes through the locale files. Sentence
  case; no emoji, no exclamation points, no em dashes; buttons are verb-first
  ("Download v0.1.0", not "View on GitHub").
- **Color and tokens**: no raw color literals in components. Tokens live in
  `src/styles.css` (`@plugin daisyui/theme` for `console` / `console-light`,
  `@theme` for type, shadows, radius, motion). Derived colors are
  `color-mix()` over tokens. Global focus ring:
  `*:focus-visible { outline: 2px solid var(--color-primary) }`. Reduced
  motion collapses durations (spinners keep their tempo).
- **Comments**: explain the WHY above the non-obvious decision; this is the
  house style. No comments that restate the code.
- **Design work**: `.commandcode/design/design-system.md` tokens are
  constraints. The three reports in `.commandcode/design/` (checkup, review,
  smell) are historical records — never edit them. Design passes finish by
  running the design skill's `scripts/check.mjs` against the repo and fixing
  every FAIL inside the request.
- **Git flow**: work on `dev`, push `dev`, fast-forward `main`. Commit only
  when asked. Commit messages end with:
  `Co-authored-by: CommandCodeBot <noreply@commandcode.ai>`
- **Truthfulness**: never claim a change that is not in the files or visible
  in the rendered output; verify before reporting done.

## 5. Testing strategy

| Layer | What | How |
|---|---|---|
| Rust unit + integration | parsers, readiness, sessions | `pnpm test:rust` (integration tests use a temporary AWS home) |
| e2e | full UI flows in chromium | `pnpm test:e2e` — `e2e/support/mock-tauri.ts` stubs the Tauri IPC, so no Rust build or display is needed; webServer runs `pnpm dev` on :1420 |
| Frontend types | app + e2e tsconfigs | `pnpm typecheck` |
| Landing | none automated | design quality gated by the design check script |

Minimum before claiming done: `pnpm typecheck`. Run the full `pnpm test` for
feature work. CI (`.github/workflows/tests.yml`) enforces fmt, clippy,
`-D warnings`, tests, typecheck, build, and e2e on every push/PR to `main`.

## 6. Release process (as-built)

Trigger: pushing a `v*.*.*` tag (or `workflow_dispatch` with a tag input —
the designed re-build path). `.github/workflows/release.yml`:

1. **prepare** — validate the tag is semver, stamp it into every manifest
   (`scripts/set-version.mjs`), create or reuse a **draft** GitHub release
   (tags containing `-` become prereleases).
2. **build matrix** — tauri-action uploads bundles into the draft: Linux
   x86_64 (`.deb`, `.rpm`, `.AppImage`, ubuntu-22.04), Linux aarch64 (same
   bundles, ubuntu-22.04-arm), Windows x86_64 (`.msi`, NSIS `.exe`),
   Windows aarch64 (same, windows-11-arm), macOS arm64 (`.dmg`).
3. **flatpak** — builds `flatpak/com.andikurnia.ssmmanager.yml` (GNOME 46
   runtime, rust + node22 SDK extensions, `pnpm` via corepack, `tauri build
   --no-bundle`) and attaches `SSM-Manager-<tag>-x86_64.flatpak`.

Nothing is pushed automatically: a human reviews the draft and publishes it.
Artifacts and notes are documented in README.md ("That produces" table).

## 7. Current development stage

**Standing rule: update this section (and any fact §1–§6 that shifts) in the
same session as every shipped feature, release, or process change. Keep every
claim verifiable against the repo.**

### Shipped

- `5a21507` — landing install section repointed at release packages
  ("Install": download CTA → `releases/latest`, platform/package list; en+ja;
  `docs/` rebuilt).
- `7aac5ef` — hero button shows the latest release version (`Download
  <tag>`): GitHub API fetch with `v0.1.0` manifest fallback injected via
  Vite `define`. Both commits are on `main`.
- Release `v0.1.0`: tag pushed; CI created the **draft** release; platform
  bundles attached. The draft is not published yet (unauthenticated API shows
  no releases — drafts are invisible until published).

### Flatpak CI failure — diagnosed, fixed, and verified on v0.2.0

- **Evidence**: Release run `46771289338` failed at "Build the Flatpak" with
  `Option parsing failed: Unknown option --share=network`; run
  `46772348491` (same `release.yml`, never changed since `1a3b2f2`) failed at
  the same step. The official flatpak-builder 1.4 command reference has no
  `--share=network` option — that flag belongs to `flatpak build`, which
  flatpak-builder invokes internally.
- **The fix took five commits, each verified by a dispatched rebuild of
  `v0.2.0`** (`gh workflow run release.yml --ref main -f tag=v0.2.0` is the
  re-build path; dispatch runs use the `release-main` concurrency group, so
  cancel the superseded run to avoid double uploads):
  1. `1b6d5a7` — `--share=network` moved from the CLI into manifest
     `build-options.build-args` (the documented place; flatpak-builder has
     no such option).
  2. `3da91f7` — runtime GNOME 46 → 47: 46's freedesktop base (23.08) has
     no `org.freedesktop.Sdk.Extension.node22` on flathub (proven by
     `error: Nothing matches …23.08`) and is EOL; 47 sits on 24.08, where
     the workflow's own extension installs always pointed.
  3. `0f901c3` — corepack's shims moved out of the read-only SDK bin dir
     (plain `corepack enable` died on EROFS); `--install-directory` into
     the build dir + `append-path`, tool caches (`COREPACK_HOME`,
     `XDG_*`, `RUSTUP_HOME`) pinned under the build dir (no writable home
     in the sandbox), untested `corepack prepare --activate` dropped.
  4. `dbff529` — current stable Rust via rustup in build-commands: the
     24.08 rust-stable extension froze at rustc 1.89 (EOL) while the lock
     needs 1.92 (tauri 2.13); matches the dtolnay stable the deb/msi jobs
     use.
  5. `d75e404` — the upload globbed `SSM-Manager-0.2.0-…` while the build
     wrote `SSM-Manager-v0.2.0-…` (`${TAG#v}` mismatch); names aligned.
- **Verified**: run `46810181886`'s Flatpak bundle job completed
  **success** — cargo release build (9m32s), `appstreamcli compose`
  Success, export (15.5 MB), bundle uploaded to the v0.2.0 draft. Still
  EOL: info banners for GNOME 47 / freedesktop 24.08 (installable, not
  errors); a future bump needs a runtime whose SDK ships a node22
  extension and a rustc ≥ the lock's floor.

### Shipped this session (landed in v0.2.0): install direct links + logo refresh

- **`6510d39` — install section direct downloads**: each package label
  (`.deb`, `.exe`, `Apple Silicon (.dmg)`, …) is now a link straight to that
  asset on the latest release. One `releases/latest` fetch (shared with the
  hero) supplies tag + asset URLs; rows render plain text until it answers
  and for assets not on the release (the `.flatpak` until its CI job passes).
  Regexes match the real asset names (`SSM.Manager_<ver>_amd64.deb`,
  `_x64-setup.exe`, `_aarch64.dmg`, …). Aria labels `run.dlAria` in en+ja.
  `docs/` rebuilt.
- **`449641d` — logo refresh**: the new mark (`public/logo.svg`, server
  racks + gear + SSM terminal bar) propagated to every consumer —
  `docs/logo.svg` copied, `src-tauri/icons/` fully regenerated with
  `pnpm tauri icon public/logo.svg` (all PNG/ICNS/ICO + android/ios),
  `logo-preview.html` now renders `<img src="public/logo.svg">` instead of
  seven inline copies of the old chevron (copy and colour chips updated),
  `dist/` refreshed by `pnpm build`.
- **This file**: `AGENTS.md` added; §7 must stay current from here on.
- **Still showing the old logo (not updated)**:
  `public/tauri.svg` (unused default-Tauri claw art, safe to delete);
  `public/logo-old.svg` (the previous mark, kept as the user's backup).
  (The landing screenshots were retaken with the new logo — see the
  "landing preview" entry below.)

### Shipped this session: recolor, new 3D mark, overlay exits, Intel macOS dropped, v0.4.0

- `1f9e421` — landing palette unified in OKLCH (dark theme carries the app's
  exact token values, `::selection` added, `.skin-dark` chips read the
  `--screen-*` constants); the design-system color section was rewritten
  (it still claimed dark-only while `console-light` ships).
- `e5d8bf8` — connect dialog and both terminal panes gained 150ms exit
  animations (`useOverlayExit` in `src/App.tsx`, `fade-out` / `dialog-out` /
  `pane-out` keyframes at `--motion-fast`); e2e asserts the dialog's computed
  `animation-name` is `dialog-out` after Cancel.
- The hero 3D mark now renders `logo.svg` (fetched as text, decoded at 1024px,
  mapped onto an extruded bone plaque) instead of the old chevron geometry,
  and `landing/public/logo.svg` is a build input so `docs/logo.svg`
  regenerates on every landing build. Shipped inside `1f9e421`.
- `d468bed` — Intel macOS removed from the release matrix (workflow matrix and
  rustup case, README artifacts table and build prose, landing install row;
  §6 updated). The v0.4.0 run confirms the job list: Prepare, Linux, Windows,
  macOS arm64, Flatpak.
- Release `v0.4.0`: tag pushed from `main` at `d468bed`; CI run
  `46844711854` green across all 5 jobs; the draft release carries the
  detailed notes and 8 assets (`.deb`, `.rpm`, `.AppImage`, `.flatpak`,
  `.msi`, NSIS `.exe`, `aarch64` `.dmg`, `.app.tar.gz`). Awaiting human
  publish per §6.

### Shipped this session: dynamic region picker with display names

- `src/regions.ts` — the bundled fallback list moved out of `App.tsx`, plus a
  code→locale-key map so the picker renders `us-east-1 · US East (N. Virginia)`
  (en+ja `region.name.*` entries; a region newer than the map renders as its
  bare code). The select widened from `w-32` to `w-72`.
- `src-tauri/src/aws/regions.rs` + `list_regions` (17 wrapped commands, 18
  total) — after sign-in the picker asks the profile's account: EC2
  `DescribeRegions` (enabled only) first; on refusal or an empty answer it
  reads `/aws/service/global-infrastructure/regions` (partition-wide, so it
  can list a not-opted-in region), querying `us-east-1` / `us-gov-west-1` /
  `cn-north-1` because that subtree is not served everywhere. Both failing
  returns `Err` and the bundled list stands, silently.
- `src/App.tsx` — the fetch is keyed on `[selected, check?.ready]`, cleared on
  profile switch and when readiness drops; `regionOptions` unions the answer
  with the profile region and the resolved region.
- e2e — `regions` on `MockScenario` (`null` = refusal); tests assert the
  dynamic option and its label, and the bundled-list fallback.
- Verified: `pnpm test` green (typecheck, 64 Rust tests, 18 e2e), `cargo fmt
  --check`, clippy `-D warnings`. Not yet exercised against a live AWS account
  in this session.

### Shipped this session: theme-aware hover ground

- `--hover-surface` (12% `--color-primary` over `--color-base-200`) now lives
  in both theme blocks. Table rows, menu items, default/outline buttons, and
  collapse summaries share it instead of their old 5–10% local mixtures, which
  washed out on `console-light` and read faintly on graphite.
  `design-system.md`'s derived-color note and button system were updated.
- Verified with rendered screenshots of a hovered row in both skins (temporary
  Playwright spec, removed) plus the full `pnpm test` gate.

### Shipped this session: Display switch on the login page

- The Display pair is now `src/components/ThemeSwitch.tsx`, rendered by both
  the app rail and the login page, so the skin is settable before the first
  session. `ThemeName`, `THEME_KEY`, and `storedTheme()` moved to
  `src/theme.ts`; `chooseTheme` in `App.tsx` anchors the reveal transition for
  either location, and the login page receives `theme`/`onTheme` as props.
- Both surfaces put Display and Language in one compact line each: on the
  app rail at its foot, on the login page in the footer band beside the
  credentials footnote. `ThemeSwitch` is label + state word + daisyUI `toggle`
  (`role="switch"`), `LanguageSwitch` is label + `select` (EN / 日本語 /
  简体中文). The old two-button pill rows are gone.
- The skin reveal runs at `--motion-theme: 900ms` instead of a hard-coded
  0.5s, so the wipe reads as a deliberate transition.
- e2e updated to the new controls: the login page switches to light, persists
  it across a reload, and the switch stays checked; the workspace theme and
  language tests drive the switch and the select.
- Verified: full `pnpm test` green (typecheck, 64 Rust tests, 20 e2e) and
  screenshots of both rails in both skins.

### Shipped this session: paired instance rows hover as one record

- An instance renders as two `<tr>`s (identity line, then tags) inside one
  `<tbody>`. Row hover used to fire per `<tr>`, so hovering one line lit only
  that line while the rest of the record stayed flat.
- `tbody` now carries `row-pair`, and `styles.css` adds
  `.table tbody.row-pair:hover tr { background-color: var(--hover-surface) }`
  so both lines paint together; the per-row `group-hover` classes were
  removed. Plain single-row tables still use `.table tbody tr:hover`.
- e2e: a new workspace test hovers the identity cell and then the tags cell,
  asserting both `<tr>`s report the same non-transparent background each
  time. Verified with rendered screenshots in both skins and the full
  `pnpm test` gate (typecheck, 64 Rust tests, 20 e2e).

### Shipped this session: IP and platform merged into one table column

- The table is down to four columns: Name, Instance (id over tags), a merged
  IP / Platform cell, and Actions. The merged cell is a `rowSpan={2}` stack —
  monospace address on the identity line, platform in muted type on the tags
  line — matching the Instance column's two-line rhythm.
- Locales: `table.ip` / `table.platform` replaced by `table.network`
  ("IP / Platform", ja "IP / プラットフォーム").
- e2e: a workspace test asserts four headers, the merged header text, and
  that one cell carries both the address and the platform. Verified with
  screenshots in both skins and the full `pnpm test` gate (typecheck, 64 Rust
  tests, 21 e2e).

### Shipped this session: public IP with per-address copy buttons

- `SsmInstance` gained `public_ip` (Rust + TS). `attach_public_ips` in
  `aws/instances.rs` enriches each page and search result from EC2
  `DescribeInstances` in 200-id chunks. It is best effort: a profile without
  `ec2:DescribeInstances`, a non-EC2 managed node, or a private-only instance
  simply leaves the field `None`. Search matching now includes the public IP.
- The merged cell shows `private · public` with an icon-only copy button
  beside each address (`CopyAddress` in `App.tsx`); the icon turns into a
  check for 1.2s after the write. `src/clipboard.ts` now owns the
  webview-safe clipboard write (async API raced against a 300ms timer, then a
  hidden-textarea fallback); the login page's copy buttons use it too. The
  layout was later restacked into labelled lines (see below).
- e2e: `web-01` shows both addresses, `db-01` shows only the private one with
  no public button, and a clipboard read confirms `54.10.0.11` after copying.
  Verified with screenshots in both skins plus `cargo fmt --check`, clippy
  `-D warnings`, and the full `pnpm test` gate (typecheck, 64 Rust tests,
  22 e2e).

### Shipped this session: IP labels stacked; platform moved to the instance line

- The Instance column now carries the platform on the identity line, after the
  id and hostname (`i-… (host) · Amazon Linux 2023`), so the platform no longer
  occupies a second column.
- The IP column stacks `Private` above `Public`. A two-column grid aligns the
  labels and addresses in both languages (`プライベート` / `パブリック`); a
  missing public address renders `—` with no copy button.
- Locales: `table.network` replaced by `table.ip`; new `ip.private` /
  `ip.public`.
- e2e: the column test asserts the platform text and the labelled IP rows; the
  copy test still reads the public address from the clipboard. Verified with
  dark/light/en/ja screenshots and the full `pnpm test` gate (typecheck, 64
  Rust tests, 22 e2e).

### Shipped this session: icon IP labels, pinned actions, equal button widths

- The Private/Public words became icons (`lock` / `globe`) with the localized
  words kept as tooltips and `sr-only` text; the two-row grid still aligns the
  addresses, and the copy buttons sit beside each.
- The table wrapper scrolls horizontally (`overflow-x-auto`) and the actions
  column is `sticky right-0` (header included, `z-30` over `z-10`) so Connect
  and Terminal stay in view at any width. Rows now carry an explicit
  `base-100` ground and the pinned cell uses `bg-inherit`, so the hover ground
  still paints through it.
- Connect and Terminal stack in one column and share a single width: `w-full`
  against the widest label, `min-w-32`, and `whitespace-nowrap`, so neither
  updates its height by wrapping — Japanese `ターミナル` stays on one line at
  360px.
- e2e: icons asserted by title; a 360px viewport test asserts both actions are
  on-screen and exactly equal in width. Verified at 1280/420/360 in both
  languages plus the full `pnpm test` gate (typecheck, 64 Rust tests, 23 e2e).

### Shipped this session: landing preview retaken to the latest view

- `docs/assets/app-main.png` (1600×900) and `app-login.png` (1440×900) were
  retaken against the current UI: new logo, four-column table, platform on
  the instance line, stacked Private/Public IPs with copy buttons, stacked
  sticky actions, and the Display/Language rows on both rails. They render
  the real app code in chromium through the e2e Tauri mock with a
  sample-data scenario (documentation addresses, `sample-sso`), captured by
  a temporary Playwright spec that was deleted after the run.
- Every highlight box in `landing/src/FeatureExplorer.tsx` and
  `Showcase.tsx` was re-measured from those pixels (Playwright element
  bounds → percent of the image); the screen-2 reel beats keep the
  `(y − 5) / 0.9` letterbox conversion. Each box was crop-checked against
  the source screenshot, and all 12 explorer features assert the right
  screenshot with the spot fully inside the frame.
- New explorer feature "Private and public IPs" (the merged IP column, en +
  ja). Copy moved with the view: search matches public IPs too, the sticky
  header wording dropped "platform", and Connect says the actions stay
  pinned to the right edge. The two-skins chips now render the real logo
  plus the Display toggle and the Language row (chips CSS restyled;
  `--chip-ink`/`--screen-ink` deleted as unused).
- `docs/` rebuilt (landing `tsc --noEmit && vite build`) in the same change;
  `pnpm typecheck` green; the design check's only FAIL is the gitignored
  `playwright-report`, outside this request.

### Current session: security review and hardening checklist

- `SECURITY.md` added: a static review at `b2f127c` with the trust model, what
  is already sound, 20 findings (`S-01`–`S-20`) with file:line evidence, and
  P0–P3 checklists with acceptance criteria and verification commands. No
  application code changed in this session; no finding was exercised against
  a live AWS account.
- The P0 set is S-01 (no CSP; `tauri.conf.json:23`), S-02 (Windows
  `cmd /C start` URL hand-off accepts cmd metacharacters in path/query), S-03
  (`workflow_dispatch` tag interpolated into `run:` at
  `release.yml:47`), and S-04 (unsigned, unhashed release artifacts).
- P1: S-05 (validate `profile`/`region`/`target` in Rust; `region` reaches
  `https://ssm.{region}.amazonaws.com`), S-06 (session token on plugin argv,
  accepted), S-07 (floating action tags, no dependency audit), S-08 (Flatpak
  runs unpinned `sh.rustup.rs`), S-09 (whole `s3.amazonaws.com` allowlisted),
  S-10 (credential file mode unchecked), S-11 (`core:default` broader than
  needed).
- Verification for any follow-up implementation is the existing gate in §5;
  S-01 and S-11 also need a real `pnpm tauri dev` pass because the chromium
  e2e mock does not exercise the webview CSP or capabilities.

### Shipped this session: P0 security hardening

- **S-01 CSP**: `src-tauri/tauri.conf.json` now carries the production `csp`
  and a `devCsp` (Vite inline script + HMR websocket), with
  `app.withGlobalTauri: false`. `freezePrototype` is deliberately off: a debug
  build with it on rendered a blank window under WebKitGTK, and the login page
  came back with it off under the same CSP. Release builds have no devtools
  because `tauri` in `Cargo.toml` does not enable the `devtools` feature.
- **S-02 Windows URL hand-off**: `launch.rs` uses
  `rundll32.exe url.dll,FileProtocolHandler`, so the URL never passes through
  `cmd`. `is_allowed_url` now accepts only RFC 3986 characters and caps the
  length; new unit tests cover quotes, pipes, carets, backticks, whitespace,
  newlines, backslashes, and over-long URLs.
- **S-03 CI injection**: `release.yml` passes the dispatch tag, ref, step
  outputs, and matrix args through `env`; no `${{ }}` remains in any `run:`
  block in either workflow.
- **S-04 verifiable releases**: a `checksums` job downloads the draft assets,
  writes `SHA256SUMS`, attests them with `actions/attest-build-provenance@v2`,
  uploads the manifest, and appends a "Verifying downloads" section to the
  release notes. README and `SECURITY.md` document the commands.
- Verification: `pnpm typecheck`, 66 Rust tests, 23 e2e, `cargo fmt --check`,
  clippy `-D warnings`, `pnpm tauri build --debug --no-bundle`, and a real
  WebKitGTK run under Xvfb with both the production CSP and `pnpm tauri dev`.
  The CSP-on and CSP-off screenshots are byte-identical. Not verified on
  Windows hardware, in a live release run, or (for sign-in, terminal, theme,
  clipboard) on a real desktop under the CSP. Commit is pending.

### Shipped this session: per-character language flip

- `src/i18n.tsx` exposes `swapKey`, bumped only when `setLang` receives a
  different language; selecting the active language is a no-op. `document.lang`
  and the localStorage choice stay in the layout effect.
- `src/components/FlipText.tsx` renders plain children until the first swap,
  then splits translated strings into per-character spans. Each instance
  remembers the `swapKey` it mounted with, so text that appears after the swap
  (data rows, overlays) stays still, and only text already on screen replays.
  Whitespace stays a text node, Latin words stay whole inside an inline-block,
  and CJK glyphs get `<wbr>` break opportunities with a small kinsoku guard.
- `src/styles.css` adds `flip-in` over the new `--motion-flip: 420ms` token
  (opacity 0 → 1, `perspective(420px) rotateX(-92deg)` → 0, origin at the
  baseline) with a 12ms stagger capped at 30 steps; `backwards` fill returns
  the spans to their flat style when the wave ends. The reduce path sets
  `animation: none`, since the start frame is invisible.
- Every translated JSX string is wrapped: 44 sites in `App.tsx`, 29 in
  `LoginPage.tsx`, plus `Chrome`, `LanguageSwitch`, `ThemeSwitch`, and
  `Terminal`. Text derived elsewhere is wrapped where it renders: `Field`
  labels, check headlines, notes and sign-in steps, dependency rows, and the
  status fallback. Region `<option>` labels stay plain (an option cannot hold
  spans), as do `title`/`aria-label`/`placeholder` attributes.
- e2e: the workspace language test asserts `.flip-text` appears, `.flip-char`
  reports `animation-name: flip-in`, and the first three command-bar
  characters step 12ms apart; the login test asserts the same on the
  login header and plane. A temporary probe captured mid-wave frames (deleted
  after the run).
- Verified: `pnpm typecheck`, 24 e2e. Rust untouched.

### Shipped this session: Simplified Chinese

- `src/locales/zh.ts` and `landing/src/locales/zh.ts` complete the third
  language, typed `Record<MsgKey, string>` like `ja.ts` (a key added to `en`
  without a zh translation fails the build). The app's `LanguageSwitch` select
  gained the 简体中文 option and the landing header already had its button;
  `normalizeLang` maps every `zh*` tag to `zh`, and the landing's `detect()`
  resolves `zh*` browser languages the same way.
- `src-tauri/src/aws/i18n.rs` now carries all three languages in one
  `Message` struct (`Lang::Zh`, `from_tag` matches a `zh` prefix). Its tests
  assert no language side is left as the English text and that placeholders
  match across all three; the frontend already passed `lang` through
  `checkProfile`.
- Landing en/ja meta and hero copy now name all three languages; README
  language claims (intro, appearance paragraph, dictionary notes, module
  list) updated. `docs/` rebuilt in the same change.
- e2e: the workspace language test now goes ja → zh (heading `托管实例`,
  `lang="zh"`, combobox relabelled `语言`) → en.
- Verified: `pnpm typecheck`, 66 Rust tests, 24 e2e, `cargo fmt --check`,
  clippy `-D warnings`, landing `tsc --noEmit && vite build`.

### Shipped this session: language-swap cascade tempo

- Every text used to start its flip at the same instant — one flat burst.
  `LangProvider` now stamps `--flip-lane` on each `.flip-text` wrapper in
  document order after every swap (layout effect, before the first frame
  paints), so the wave sweeps rail → toolbar → table instead of lighting up
  everywhere at once. The step is `min(24ms, 600ms / texts)`: a crowded page
  tightens its tempo so the whole sweep still lands inside 600ms.
- `FlipText` delays became `calc(var(--flip-lane) * var(--flip-lane-step) +
  own step)`; the in-string wave (12ms/char, 30-step cap) is unchanged. The
  new `--flip-lane-step` token sits next to `--motion-flip` and reads 0ms
  until stamped, so a missed stamp degrades to the old flat burst. Only the
  app flips — the landing has no `FlipText`.
- e2e: the workspace language test now checks the 12ms step as a difference
  (not absolute values, which the lane offsets shift), asserts the command
  bar starts past zero (the rail precedes it), and compares `--flip-lane`
  between rail and bar to pin the cascade order.
- Verified: `pnpm test` (typecheck, 66 Rust tests, 24 e2e).

### Shipped this session: login page redesign — no rail, dominant Sign in, footer

- The login page's 21rem rail is gone. `.login-shell` is now a flex column:
  `login-plane` (one 34rem centered column: brand → profile picker →
  identity and verdict beside its commit row → dependency card) and
  `login-footer` (credentials footnote left, Display + Language right). The
  intermediate header band was dropped again in the follow-up below — the
  brand heads the column. The footer sits on `base-200` with a hairline edge
  — the frame the rail used to give.
- Sign in is the page's dominant control: `btn-lg` primary, in
  `.login-actions` beside the smaller Refresh — the only `btn-lg` in the
  app, documented in the design system's button section. The profile section
  now renders only when `profiles !== null` (the rail used to show a loading
  menu beside the plane's spinner).
- `.login-rail` CSS is deleted (structure, entrance animation, the 860px
  rules); the footer takes `view-in` at 160ms around the plane's 100ms.
- e2e: login selectors moved (`.login-brand .flip-text`), and the theme,
  language, and footnote tests now exercise the footer. The geometry
  assertion was reworked in the follow-up below (side-by-side row).
- Verified: `pnpm test` (typecheck, 66 Rust tests, 24 e2e), the design check
  script (no FAILs inside this request's files), and full-page screenshots
  at 1280 and 375.

### Shipped this session: login fit, confirmations, readiness tooltip

- The header band is gone: the brand heads the centered column, and
  `.login-shell` is `height: 100vh` with `.login-plane` at `flex: 1;
  min-height: 0; overflow-y: auto` — the settled page fits the default
  1040×700 window without scrolling (locked by an e2e fit test) and
  `login-footer` stays pinned to the bottom; the plane scrolls internally
  only when content truly outgrows the window (an auto-opened install
  drawer).
- The verdict and its actions share one row: identity inlines to a single
  line (picker, name, badge, account), `.login-status` sits left and
  `.login-actions` (Refresh + `btn-lg` Sign in) sits right. Notes and
  sign-in steps moved into a hover/focus popover on `.login-status`
  (`bg-base-200`, hairline, `--shadow-lg`, new `info` icon in `Chrome.tsx`);
  `aria-describedby` keeps the content announced while the panel is closed,
  and the text sits at `base-content/80` (9.54:1, APCA Lc 66 — measured via
  the design check's `--pair`; `/70` measured Lc 55 and was rejected).
- Every action that leaves the app now asks first, on the connect dialog's
  pattern: `useOverlayExit` moved from `App.tsx` to `Chrome.tsx` and is
  shared by three dialogs — connect, **log out** (rail button → confirm →
  `logout_profile`), and **open in browser** (Download and Install-guide
  links → confirm naming the exact URL). New copy `dialog.openExternal*` /
  `dialog.logout*` in en, ja, zh.
- e2e: the download test waits for the dependency scan and opens the
  collapsed drawer deliberately (the drawer auto-collapses once both tools
  are present — the old visibility-only assert raced that); the fit test
  runs at 1040×700 with reduced motion after a settle wait (entrance delays
  and the drawer's 150ms hold are transients, not the settled page); the
  geometry assert pins status and actions to one row; the tooltip hover and
  both new dialogs are covered.
- Verified: `pnpm test` (typecheck, 66 Rust tests, 25 e2e), the design
  check (no FAILs inside this request's files; the two remaining FAILs are
  the generated `playwright-report` and the system preview's stale hashed
  CSS link), and screenshots at 1040×700 and 375.

### Shipped this session: credential-refusal popup before re-login

- Every token-requiring request that fails `isAuthError` routes through
  `noteAuthFailure`: instance list/search/pagination, region discovery (its
  catch used to swallow everything; policy refusals still fall back to the
  bundled list), connect resolution and hand-off, and the session/sign-in
  PTYs via Terminal's `onAuthError`.
- Over the workspace a failure shows an instruction popup (`dialog.cred*` in
  en/ja/zh: title, lead, one `Go to login` button) instead of redirecting by
  itself: `credentialNotice` holds the message, the workspace stays visible
  behind the backdrop, and only the button converts it to `authFailed` (after
  the 150ms exit) so the gate lands on the login page with the raw refusal
  in its alert. On the login page the failure keeps the old direct path —
  the alert there already reports it.
- The notice clears wherever `authFailed` does (Refresh, profile switch,
  sign-in finished), so a stale popup can never reopen after recovery.
- e2e: the mock gained `scenario.authError` (instance requests throw it); the
  new test asserts the popup appears without leaving the workspace, then that
  `Go to login` lands on the login page with the `ExpiredToken` alert.
- Verified: `pnpm test` (typecheck, 66 Rust tests, 26 e2e).

### Release v0.6.0

- Tag `v0.6.0` pushed from `main` at `8282588`; CI run `47279213558` green
  across all six jobs (prepare, Linux, Windows, macOS, flatpak, checksums).
  The **draft** release carries the full "What's changed since v0.5.0" notes
  (security pass, Simplified Chinese, flip cascade, login redesign, the three
  confirmations, credential-refusal popup) plus the CI-appended "Verifying
  downloads" section, and nine assets: deb, rpm, AppImage, flatpak, msi,
  NSIS exe, arm64 dmg, app.tar.gz, SHA256SUMS. Awaiting human publish per §6.
- Landing refreshed for the release (`e9b0732`): `app-login.png` retaken
  against the redesigned login page (1440×900, sample-sso scenario, install
  drawer open), the three login highlight boxes in `FeatureExplorer` and the
  three screen-2 reel beats plus callouts in `Showcase` re-measured (the
  composition conversion `(y−5)/0.9` still holds), manifests stamped to
  0.6.0 so the hero's fallback version matches, `docs/` rebuilt.
- Two CI fixes were needed on the way, each verified by re-cutting the tag
  (moved only pre-publish; the draft survives because prepare reuses it by
  tag name):
  - `96003b0` — the stamp step needs `shell: bash`: Windows defaults to
    pwsh, where `"$TAG"` is empty, so the env-based security refactor had
    only ever worked on bash runners.
  - `8282588` — the checksums job (new in the security pass, first live run)
    had no checkout, so `gh release download` failed with "not a git
    repository"; every other gh-calling job checks out.
- Verified: the full release run; `pnpm test` green at `7f54cbb` (typecheck,
  66 Rust tests, 26 e2e); `cargo fmt --check` and clippy `-D warnings` clean
  at the tagged commit; landing `tsc --noEmit && vite build`.

### Shipped this session: landing language switcher becomes a dropdown

- The header's three-button language join is one daisyUI dropdown now:
  a fixed-width trigger naming the current tongue (EN / 日本語 / 简体中文)
  with a chevron, and a `menu` of the three beneath it (`dropdown-end`,
  right-aligned to the trigger). Picking a language updates the trigger,
  blurs to close the focus-based menu, and flips `<html lang>` as before;
  the current row keeps the amber `menu-active` tint the join's active pill
  used (`.lang-seg` rule retargeted from `.join-item.btn-active`).
- `LANG_LABELS` / `LANG_ORDER` live next to the theme constants — labels
  name themselves in their own tongue, which is why they never translate.
- Verified: landing `tsc --noEmit && vite build` (`docs/` rebuilt in the
  same change), a Playwright pass against the built `docs/` asserting the
  menu drops below the trigger, shares its right edge, stays in viewport,
  stacks above the hero, carries three tinted rows, and that selecting 日本語
  updates the trigger and `<html lang>`; design check shows no new FAILs.
  (The screenshot eyeball was blocked by a wrong-image attachment glitch —
  verification is the DOM/computed-style assertions above.)

### Shipped this session: Linux arm64 and Windows arm64 packages

- The release matrix (5 jobs) gained **Linux aarch64** on
  `ubuntu-22.04-arm` — same glibc baseline as the x86 build, producing
  `_arm64.deb`, `aarch64.rpm`, `aarch64.AppImage` — and **Windows
  aarch64** on `windows-11-arm`, producing `_arm64-setup.exe` and
  `_arm64_en-US.msi`. The flatpak stays x86_64. Both runners are free and
  unlimited on public repos (GitHub's runner reference).
- The landing install list splits by processor: five rows (`Linux · x86_64`
  Intel / AMD, `Linux · arm64` 64-bit ARM, `Windows · x86_64` Intel / AMD,
  `Windows · arm64` 64-bit ARM, `macOS · arm64` Apple Silicon) with the
  gloss muted beside the label. Every asset regex is pinned to its
  architecture (`amd64`/`x86_64` vs `arm64`/`aarch64`) so a row can never
  claim the other family's file; the `run.lead` copy names both processor
  families in en/ja/zh. README's artifact table gained the arm rows.
- **Verified** by re-dispatching the release workflow on `v0.6.0`
  (`gh workflow run release.yml --ref main -f tag=v0.6.0`, run
  `47288616113`, all 7 jobs green): the draft now carries 14 assets
  including the five new arm files, `SHA256SUMS` regenerated over all of
  them, and a script checked each of the 12 landing regexes against the
  real asset names — exactly one match per row. Landing
  `tsc --noEmit && vite build` green (`docs/` rebuilt in the same change);
  design check shows no new FAILs.

### Release v0.7.0

- Tag `v0.7.0` pushed from `main` at `27b5138`; CI run `47293145137` green
  across all eight jobs (prepare, five bundle jobs, flatpak, checksums —
  the arm rust-caches from the v0.6.0 re-dispatch hit, so the whole run
  took ~16 minutes). The **draft** release carries the full "What's changed
  since v0.6.0" notes (arm packages, landing processor rows, language
  dropdown) plus the CI-appended "Verifying downloads" section, and 14
  assets — the same set as v0.6.0's arm build, stamped 0.7.0. Awaiting
  human publish per §6.
- Release prep (`27b5138`): manifests stamped to 0.7.0 (hero fallback
  matches), `docs/` rebuilt, AGENTS arm-package record committed. The stale
  `release/0.1.0` branch was fast-forwarded with the rest.
- Verified before tagging: `main` green on tests.yml at the tagged commit
  (typecheck, 66 Rust tests, 26 e2e); landing build green.

### Shipped this session: background session-link and reachability checks

Work lives on branch `feat/session-link-monitor`, pushed but **not** merged
into `dev` — it was cut so it could be continued off-site.

- **Session link monitor** (`src-tauri/src/aws/monitor.rs`): one thread per
  live PTY polls `DescribeSessions` every 10s and emits
  `ssm-connection-status` (`{id, state, detail?}`, `state` ∈ `ok` / `dead` /
  `unreachable` / `auth`) only when the link changes, then stops itself once
  `PtyRegistry::contains` says the pty is gone. A policy that forbids
  `DescribeSessions` falls back to `DescribeInstanceInformation`'s ping
  (Online = ok, anything else = dead). Started from `pty::start_session`.
- **Probe plumbing** (`aws/client.rs`): `ProbeFailure` split into
  `Unreachable` / `Auth` / `Service { code, message }`, with `is_auth_code`
  and `is_permission_code` shared by `explain()` and `classify()` so the
  message and the classification can never disagree about an error.
- **Profile reachability**: `probe_aws` (`lib.rs`) over `instances::probe` —
  one cheap `DescribeInstanceInformation` page. A refusal AWS *answered*
  still reports `ok`, because reachability is proven either way.
- **Frontend**: `api.ts` gains `probeAws`, `CONNECTION_EVENT`, and the
  `Link` / `ConnectionChange` / `ProbeResult` types mirroring Rust.
  `Terminal.tsx` subscribes, filters on its pty id, and renders a strip
  above the terminal — `dead` → "Close session", `unreachable` → detail plus
  "Retry" (re-probes at once rather than waiting a poll), `auth` → routed to
  `noteAuthFailure` exactly once behind a ref, so the credential notice
  appears when the pane closes. `App.tsx` runs `probeAws` every 60s and on
  `visibilitychange`, showing a workspace banner for `unreachable` and
  routing `auth` through `noteAuthFailure`; the state clears on profile
  switch or readiness drop. `noteAuthFailure` is reached through a ref so
  the probe effect does not restart on every readiness re-check.
- **i18n**: `link.*` and `reach.*` keys in en/ja/zh. The banner's action is
  `link.closeSession` ("Close session"), deliberately distinct from the
  header's `action.close` so the two buttons are separately addressable.
- **e2e**: `MockScenario` gains `probeState` / `probeDetail`; the fixture
  gains `mock.reportLink()` — waits for the subscription and the pty id
  before emitting, exactly as `endSession` does — and `mock.setProbe()`.
  Five new tests cover the dead banner and its close, the unreachable
  banner and its retry, `auth` landing on the credential notice, the
  workspace banner and its retry, and the absence of a banner when healthy.
- Verified: `pnpm test` green (typecheck, 75 Rust tests, 31 e2e),
  `cargo fmt --check`, clippy `-D warnings`. Nothing here was exercised
  against a live AWS account in this session.

### Next stage: Snap Store release (researched, ready to implement)

Sources: Tauri's official Snapcraft guide, Snapcraft 9 docs, a real-world
Tauri v2 snapcraft writeup, and this repo's host-dependency analysis.

- **License decision: Apache-2.0** — add a root `LICENSE` file in this stage
  (repo currently has none; the store listing wants one).
- **Confinement: classic.** The app needs hidden `~/.aws` (the snap `home`
  interface covers non-hidden files only), the host `aws` CLI and
  `session-manager-plugin` (PATH scan in `deps.rs`, PTY execution in
  `pty.rs`), and host terminal emulators / `xdg-open` (`launch.rs`).
  Strict confinement would break sign-in, connect, and terminal hand-off.
  Rejected: strict + gnome extension + webkit layout (fine for Tauri, not for
  these host integrations); strict + bundled AWS CLI (~150 MB extra, browser
  hand-off still broken). Precedent: VS Code / Chrome / Android Studio snaps.
  Cost: manual store approval plus host `libwebkit2gtk-4.1-0` (same as the
  .deb).
- **`snapcraft.yaml` at repo root** (Tauri official recipe shape): `name:
  ssm-manager` (store availability checked — page 404 = unregistered),
  `base: core24`, version stamped from the tag, `summary: AWS SSM sessions
  without the CLI` (32 chars), `grade: stable`, `license: Apache-2.0`,
  `confinement: classic`, app = `usr/bin/ssm-manager` + generated .desktop
  (sed the `Icon=` path). One `dump` part: `build-snaps: node/22/stable,
  rustup/latest/stable`, `build-packages` = the release.yml Linux list,
  override-build = corepack → `pnpm install --frozen-lockfile` → `pnpm tauri
  build -- --bundles deb` → `dpkg -x` → desktop Icon fix. No extension, no
  layout, no stage-packages, no PPA (add only if the build demands it).
- **Extend `scripts/set-version.mjs`** to stamp `snapcraft.yaml`; update the
  README list of stamped manifests.
- **`release.yml` new `snap` job** (needs: prepare): ubuntu-24.04, apt build
  deps, stamp, install snapcraft, `snapcraft pack --destructive-mode`,
  attach the `.snap` to the draft release (symmetry with flatpak), then a
  publish step gated behind `SNAPCRAFT_STORE_CREDENTIALS`
  (`snapcraft export-login` → GitHub secret; `snapcore/action-publish` →
  `beta`) so the workflow is safe before the store account exists.
- **Manual store steps (user)**: UbuntuOne account → `snapcraft register
  ssm-manager` → classic-confinement request with justification (the app
  must read `~/.aws`, execute host AWS CLI and session-manager-plugin, and
  launch host terminal emulators; core flows are impossible under strict) →
  listing: icon from `src-tauri/icons`, screenshots from
  `docs/assets/app-main.png` + `app-login.png`, license Apache-2.0,
  website/GitHub links, category.
- **Channel policy**: stable tags → `beta`; `*-rc*` tags → `edge`;
  promotion to candidate/stable is a manual `snapcraft promote` (mirrors the
  draft-release philosophy — never auto-publish to stable).
- **Local verification**: pack → `sudo snap install ./ssm-manager_*.snap
  --dangerous` on Ubuntu 24.04 with `libwebkit2gtk-4.1-0` → smoke: launch,
  profile list, sign-in, connect, terminal hand-off (host aws + plugin
  present).
- **Follow-ups gated on first stable publish**: Snap row in the README
  release table; `snap` in the landing PACKAGES list (then rebuild `docs/`).

## 8. Working agreement

1. Read this file first; README.md for user-facing prose;
   `.commandcode/design/design-system.md` for visual constraints.
2. Follow the conventions in §4 exactly — they are the repo's accumulated
   decisions, not suggestions.
3. Run the minimum verification for the change type (§5) before reporting
   done, and state what was and was not verified.
4. Update §7 before ending a session that changed the development stage.
