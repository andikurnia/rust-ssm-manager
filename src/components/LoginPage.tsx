import { Fragment, useEffect, useState, type ReactNode } from "react";

import {
  dependencyInfo,
  openUrl,
  type AwsEnv,
  type DependencyInfo,
  type Profile,
  type ProfileCheck,
} from "../api";
import { writeClipboard } from "../clipboard";
import { MARK, useI18n, withNodes } from "../i18n";
import type { MsgKey } from "../locales/en";
import type { ThemeName } from "../theme";
import { Icon, ProfileMenu, localizeNotes, useDisclosure, useOverlayExit } from "./Chrome";
import FlipText from "./FlipText";
import LanguageSwitch from "./LanguageSwitch";
import ThemeSwitch from "./ThemeSwitch";

/**
 * The whole screen whenever the selected profile cannot authenticate: no
 * session at all, an expired SSO or `aws login` token, or a broken
 * assume-role chain. Listing instances would only produce an error, so the
 * app redirects here instead and spends the space on the fix — picking a
 * profile and running its sign-in command.
 */
export default function LoginPage({
  profiles,
  selected,
  onSelect,
  profile,
  check,
  env,
  error,
  authError,
  busy,
  onRefresh,
  onSignIn,
  refreshNonce,
  theme,
  onTheme,
}: {
  profiles: Profile[] | null;
  selected: string | null;
  onSelect: (name: string) => void;
  profile: Profile | null;
  check: ProfileCheck | null;
  env: AwsEnv | null;
  error: string | null;
  /** Failure from a call whose credentials the SDK refused to use. */
  authError: string | null;
  busy: boolean;
  onRefresh: () => void;
  onSignIn: () => void;
  /** Bumped by every Refresh, so the dependency card re-scans the PATH. */
  refreshNonce: number;
  /** The console skin plus the shared switcher handler: the Display pair is
   *  reachable before the first session, not only inside the app shell. */
  theme: ThemeName;
  onTheme: (next: ThemeName, origin: HTMLElement) => void;
}) {
  const { t, lang } = useI18n();
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  const [urlBusy, setUrlBusy] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [urlClosing, dismissUrl] = useOverlayExit();

  /** Leaving for the browser waits for a confirm that names the URL. */
  const confirmOpen = () => {
    if (!pendingUrl) return;
    setUrlBusy(true);
    setUrlError(null);
    void openUrl(pendingUrl)
      .then(() => dismissUrl(() => setPendingUrl(null)))
      .catch((cause) => setUrlError(String(cause)))
      .finally(() => setUrlBusy(false));
  };

  /** The verdict's detail exists only when there is any: notes or steps. */
  const detail = Boolean(
    check && (check.notes.length > 0 || check.sign_in_steps.length > 0),
  );

  return (
    <div className="login-shell bg-base-100 text-base-content">
      {/* One centered column: brand, decision, commit — a single surface,
          not chrome wrapped around one. */}
      <main className="login-plane">
        <div className="login-brand flex items-center justify-center gap-3">
          <img
            src="/logo.svg"
            alt=""
            className="size-10 shrink-0"
            width={40}
            height={40}
          />
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight">
              SSM Manager
            </h1>
            <p className="text-sm text-base-content/80">
              <FlipText>{t("brand.tagline")}</FlipText>
            </p>
          </div>
        </div>
        {error && (
          <div className="space-y-2">
            <div role="alert" className="alert alert-error alert-soft text-sm">
              <span>{error}</span>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                className="btn btn-sm"
                onClick={onRefresh}
                disabled={busy}
              >
                {busy ? (
                  <span className="loading loading-spinner loading-xs" />
                ) : (
                  <>
                    <Icon name="refresh" className="size-3.5" />
                    <FlipText>{t("action.retry")}</FlipText>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* The SDK refused the credentials: shown here because this page is
            where that failure lands. The gate stays closed until a sign-in or
            a Refresh proves they work again. */}
        {authError && (
          <div role="alert" className="alert alert-error alert-soft text-sm">
            <span>{authError}</span>
          </div>
        )}

        {profiles === null && !error && (
          <div className="flex flex-col items-center justify-center gap-2 py-10 text-sm text-base-content/60">
            <span className="loading loading-spinner loading-md" />
            <span>
              <FlipText>{t("login.loadingProfiles")}</FlipText>
            </span>
          </div>
        )}

        {profiles && profiles.length === 0 && (
          <NoProfiles env={env} onReload={onRefresh} />
        )}

        {/* One compact block: picker and identity share a line, then the
            verdict sits beside its actions. Notes and steps ride a hover
            tooltip, so the page never grows past the window. */}
        {profiles !== null && (
          <div className="flex flex-col gap-2">
            <span className="micro">
              <FlipText>{t("rail.profile")}</FlipText>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <ProfileMenu
                profiles={profiles}
                selected={selected}
                onSelect={onSelect}
              />
              {profile && (
                <>
                  <span className="font-mono text-sm font-medium">
                    {profile.name}
                  </span>
                  <span className="badge badge-outline badge-xs">
                    <FlipText>{t(`kind.${profile.kind}`)}</FlipText>
                  </span>
                  {profile.account_id && (
                    <span className="font-mono text-xs text-base-content/60">
                      {profile.account_id}
                    </span>
                  )}
                </>
              )}
            </div>

            {profile && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  className="login-status group relative flex items-center gap-2 text-xs text-base-content/80"
                  tabIndex={detail ? 0 : undefined}
                  aria-describedby={detail ? "readiness-detail" : undefined}
                >
                  {check ? (
                    <>
                      <span
                        className={`inline-block size-2 shrink-0 rounded-full ${
                          check.ready ? "bg-success" : "bg-warning"
                        }`}
                        aria-hidden="true"
                      />
                      <span>
                        <FlipText>{check.headline}</FlipText>
                      </span>
                      {detail && (
                        <Icon name="info" className="size-3.5 opacity-60" />
                      )}
                    </>
                  ) : (
                    !error && (
                      <span className="flex items-center gap-2 text-base-content/60">
                        <span className="loading loading-spinner loading-xs" />
                        <FlipText>{t("login.checking")}</FlipText>
                      </span>
                    )
                  )}

                  {/* The detail rides with the verdict: hover or keyboard
                      focus opens it, and aria-describedby keeps it
                      announced even while the panel is closed. */}
                  {detail && check && (
                    <div
                      id="readiness-detail"
                      className="absolute left-0 top-full z-40 mt-1 hidden w-96 max-w-[calc(100vw-3rem)] rounded-box border border-base-300/60 bg-base-200 p-3 text-left shadow-lg group-hover:block group-focus-within:block"
                    >
                      {check.notes.length > 0 && (
                        <ul className="ml-4 list-disc space-y-1 text-sm text-base-content/80">
                          {check.notes.map((note) => (
                            <li key={note}>
                              <FlipText>{localizeNotes(note, lang)}</FlipText>
                            </li>
                          ))}
                        </ul>
                      )}
                      {check.sign_in_steps.length > 0 && (
                        <ol
                          className={`space-y-2 text-sm${
                            check.notes.length > 0
                              ? " mt-2 border-t border-base-300/60 pt-2"
                              : ""
                          }`}
                        >
                          {check.sign_in_steps.map((step, index) => (
                            <li key={step} className="flex gap-2">
                              <span className="badge badge-ghost badge-xs mt-0.5 shrink-0 font-mono">
                                {index + 1}
                              </span>
                              <span>
                                <FlipText>{step}</FlipText>
                              </span>
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  )}
                </div>

                {/* Commit beside the verdict: Sign in stays the dominant
                    control, Refresh the smaller path next to it. */}
                <div className="login-actions flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={onRefresh}
                    disabled={busy}
                  >
                    {busy ? (
                      <span className="loading loading-spinner loading-xs" />
                    ) : (
                      <>
                        <Icon name="refresh" className="size-3.5" />
                        <FlipText>{t("action.refresh")}</FlipText>
                      </>
                    )}
                  </button>
                  {check?.launch_command && (
                    <button
                      type="button"
                      className="btn btn-primary btn-lg"
                      onClick={onSignIn}
                    >
                      <Icon name="terminal" className="size-5" />
                      <FlipText>{t("action.signIn")}</FlipText>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        <DependenciesCard
          refreshNonce={refreshNonce}
          onRequestOpen={(url) => {
            setUrlError(null);
            setPendingUrl(url);
          }}
        />
      </main>

      {/* Footer band: metadata left, preferences right — the rail's buried
          switches now live at the page's foot. */}
      <footer className="login-footer">
        <p className="text-xs text-base-content/80">
          <FlipText>
            {env
              ? withNodes(t("login.credsFootPath", { path: MARK }), [
                  <span key="path" className="font-mono">
                    {env.config_path}
                  </span>,
                ])
              : t("login.credsFoot")}
          </FlipText>
        </p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <ThemeSwitch theme={theme} onTheme={onTheme} />
          <LanguageSwitch />
        </div>
      </footer>

      {/* Leaving for the browser: confirm first, with the exact URL. */}
      {pendingUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className={
              "dialog-backdrop absolute inset-0 bg-black/50" +
              (urlClosing ? " is-closing" : "")
            }
            aria-hidden="true"
            onClick={() => {
              if (!urlBusy) dismissUrl(() => setPendingUrl(null));
            }}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("dialog.openExternalAria")}
            className={
              "relative w-full max-w-md rounded-box border border-base-300/60 bg-base-100 p-5 shadow-xl" +
              (urlClosing ? " is-closing" : "")
            }
          >
            <h3 className="text-base font-semibold">
              <FlipText>{t("dialog.openExternalTitle")}</FlipText>
            </h3>
            <p className="mt-2 text-sm text-base-content/70">
              <FlipText>{t("dialog.openExternalLead")}</FlipText>
            </p>
            <pre className="mt-2 overflow-x-auto rounded-box bg-base-200 p-3 text-left font-mono text-sm break-all">
              {pendingUrl}
            </pre>
            {urlError && (
              <div
                role="alert"
                className="alert alert-error alert-soft mt-3 text-sm"
              >
                <span>{urlError}</span>
              </div>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => dismissUrl(() => setPendingUrl(null))}
                disabled={urlBusy || urlClosing}
              >
                <FlipText>{t("action.cancel")}</FlipText>
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={confirmOpen}
                disabled={urlBusy || urlClosing}
              >
                {urlBusy ? (
                  <span className="loading loading-spinner loading-xs" />
                ) : (
                  <Icon name="externalLink" className="size-4" />
                )}
                <FlipText>{t("dialog.openBrowser")}</FlipText>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** OS/arch keys the install table speaks; detection always maps onto these. */
type OsKey = "linux-x64" | "linux-arm" | "macos" | "windows";

type OsInstall = {
  /** The OS's own name — a product name, kept literal. */
  label: string;
  /** Download buttons and footnotes are prose and go through the dict. */
  cli: { cmd: string; url: string; label: MsgKey };
  smp: { cmd: string; url: string; label: MsgKey; foot?: MsgKey };
  /** Debian/Ubuntu variant; chosen over `smp` when the distro family says so. */
  smpDebian?: { cmd: string; url: string; label: MsgKey; foot?: MsgKey };
};

const OS_ORDER: OsKey[] = ["linux-x64", "linux-arm", "macos", "windows"];

/** Official AWS download URLs and the commands that install them, per OS —
 *  the hosts in here are exactly what Rust's `open_url` allowlist accepts. */
const INSTALL: Record<OsKey, OsInstall> = {
  "linux-x64": {
    label: "Linux · x86_64",
    cli: {
      cmd: 'curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o awscliv2.zip\nunzip awscliv2.zip\nsudo ./aws/install',
      url: "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip",
      label: "dl.zip",
    },
    smp: {
      cmd: 'curl -o session-manager-plugin.rpm "https://s3.amazonaws.com/session-manager-plugin/downloads/latest/Linux_64bit/session-manager-plugin.rpm"\nsudo rpm -i session-manager-plugin.rpm',
      url: "https://s3.amazonaws.com/session-manager-plugin/downloads/latest/Linux_64bit/session-manager-plugin.rpm",
      label: "dl.rpm",
      foot: "foot.debianRpm",
    },
    smpDebian: {
      cmd: 'curl -o session-manager-plugin.deb "https://s3.amazonaws.com/session-manager-plugin/downloads/latest/Ubuntu_64bit/session-manager-plugin.deb"\nsudo dpkg -i session-manager-plugin.deb',
      url: "https://s3.amazonaws.com/session-manager-plugin/downloads/latest/Ubuntu_64bit/session-manager-plugin.deb",
      label: "dl.deb",
      foot: "foot.rpmFamily",
    },
  },
  "linux-arm": {
    label: "Linux · arm64",
    cli: {
      cmd: 'curl "https://awscli.amazonaws.com/awscli-exe-linux-aarch64.zip" -o awscliv2.zip\nunzip awscliv2.zip\nsudo ./aws/install',
      url: "https://awscli.amazonaws.com/awscli-exe-linux-aarch64.zip",
      label: "dl.zip",
    },
    smp: {
      cmd: 'curl -o session-manager-plugin.rpm "https://s3.amazonaws.com/session-manager-plugin/downloads/latest/Linux_ARM64bit/session-manager-plugin.rpm"\nsudo rpm -i session-manager-plugin.rpm',
      url: "https://s3.amazonaws.com/session-manager-plugin/downloads/latest/Linux_ARM64bit/session-manager-plugin.rpm",
      label: "dl.rpm",
      foot: "foot.debianRpm",
    },
    smpDebian: {
      cmd: 'curl -o session-manager-plugin.deb "https://s3.amazonaws.com/session-manager-plugin/downloads/latest/Ubuntu_64bit/session-manager-plugin.deb"\nsudo dpkg -i session-manager-plugin.deb',
      url: "https://s3.amazonaws.com/session-manager-plugin/downloads/latest/Ubuntu_64bit/session-manager-plugin.deb",
      label: "dl.deb",
      foot: "foot.arm64Rpm",
    },
  },
  macos: {
    label: "macOS",
    cli: {
      cmd: 'curl "https://awscli.amazonaws.com/AWSCLIV2.pkg" -o AWSCLIV2.pkg\nsudo installer -pkg AWSCLIV2.pkg -tgt /',
      url: "https://awscli.amazonaws.com/AWSCLIV2.pkg",
      label: "dl.pkg",
    },
    smp: {
      cmd: 'curl "https://s3.amazonaws.com/session-manager-plugin/downloads/latest/macOS_64bit/session-manager-plugin.pkg" -o session-manager-plugin.pkg\nsudo installer -pkg session-manager-plugin.pkg -tgt /',
      url: "https://s3.amazonaws.com/session-manager-plugin/downloads/latest/macOS_64bit/session-manager-plugin.pkg",
      label: "dl.pkg",
      foot: "foot.homebrew",
    },
  },
  windows: {
    label: "Windows",
    cli: {
      cmd: 'msiexec /i "https://awscli.amazonaws.com/AWSCLIV2.msi"',
      url: "https://awscli.amazonaws.com/AWSCLIV2.msi",
      label: "dl.msi",
    },
    smp: {
      cmd: 'msiexec /i "https://s3.amazonaws.com/session-manager-plugin/downloads/latest/Windows_64bit/session-manager-plugin.msi"',
      url: "https://s3.amazonaws.com/session-manager-plugin/downloads/latest/Windows_64bit/session-manager-plugin.msi",
      label: "dl.msi",
      foot: "foot.windows",
    },
  },
};

const CLI_DOCS =
  "https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html";
const SMP_DOCS =
  "https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html";

/** Maps Rust's `os`/`ARCH` constants onto the install table's keys. */
function detectedOsKey(os: string, arch: string): OsKey {
  if (os === "windows") return "windows";
  if (os === "macos") return "macos";
  if (
    os === "linux" &&
    (arch === "aarch64" || arch === "arm64" || arch === "arm")
  ) {
    return "linux-arm";
  }
  return "linux-x64";
}

/** What the webview reports, used before Rust answers or when it cannot. */
function browserOsKey(): OsKey {
  const ua = navigator.userAgent ?? "";
  const platform = navigator.platform ?? "";
  if (/Win/i.test(platform) || /Windows/i.test(ua)) return "windows";
  if (/Mac/i.test(platform) || /macOS|Macintosh/.test(ua)) return "macos";
  return "linux-x64";
}

/** Debian and its derivatives take .deb; any other identified Linux distro
 *  takes .rpm (Amazon Linux, Fedora, RHEL, openSUSE all ship rpm packages).
 *  No os-release means no claim: the rpm entry stays with a docs footnote. */
function distroFamily(deps: DependencyInfo | null): "debian" | "rpm" | null {
  if (!deps?.distro_id) return null;
  const hay = `${deps.distro_id} ${deps.distro_like ?? ""}`.toLowerCase();
  if (hay.includes("debian") || hay.includes("ubuntu")) return "debian";
  return "rpm";
}

type DepRow = {
  key: string;
  name: string;
  why: ReactNode;
  cmd: string;
  url: string;
  label: MsgKey;
  foot?: MsgKey;
  docs: string;
};

/**
 * The login view's install helper: says what is already on this machine,
 * which OS the links target (detected, but overridable — people install for
 * the box they are about to move to), and hands over copyable commands plus
 * the official downloads. A failed scan degrades to links without statuses
 * rather than blocking the card.
 */
function DependenciesCard({
  refreshNonce,
  onRequestOpen,
}: {
  refreshNonce: number;
  /** Every outbound URL waits for the page-level confirm dialog. */
  onRequestOpen: (url: string) => void;
}) {
  const { t } = useI18n();
  const [deps, setDeps] = useState<DependencyInfo | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [override, setOverride] = useState<OsKey | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  /** The install drawer: open while something is missing, collapsed on a
   *  machine that already has everything. */
  const steps = useDisclosure(true);

  // The scan decides the drawer — a finished install stops showing
  // instructions, a missing tool opens them.
  useEffect(() => {
    if (!deps) return;
    steps.settle(!(deps.aws_cli.installed && deps.ssm_plugin.installed));
  }, [deps]);

  // Re-runs on every Refresh: installing a tool is only visible afterwards.
  useEffect(() => {
    let cancelled = false;
    dependencyInfo()
      .then((info) => {
        if (!cancelled) {
          setDeps(info);
          setUnavailable(false);
        }
      })
      .catch(() => {
        if (!cancelled) setUnavailable(true);
      });

    return () => {
      cancelled = true;
    };
  }, [refreshNonce]);

  const detected = deps ? detectedOsKey(deps.os, deps.arch) : browserOsKey();
  const osKey = override ?? detected;
  const install = INSTALL[osKey];
  const family = distroFamily(deps);
  // On Linux the distro decides the plugin package; elsewhere the OS entry
  // itself is the whole answer.
  const smp =
    osKey.startsWith("linux") && family === "debian" && install.smpDebian
      ? install.smpDebian
      : install.smp;
  const detectedLabel = deps?.distro_pretty
    ? `${deps.distro_pretty} · ${deps.arch}`
    : INSTALL[detected].label;

  const rows: DepRow[] = [
    {
      key: "cli",
      name: "AWS CLI v2",
      why: withNodes(t("deps.cliWhy", { a: MARK, b: MARK }), [
        <span key="a" className="font-mono text-xs">
          aws sso login
        </span>,
        <span key="b" className="font-mono text-xs">
          aws login
        </span>,
      ]),
      ...install.cli,
      docs: CLI_DOCS,
    },
    {
      key: "smp",
      name: "Session Manager plugin",
      why: withNodes(t("deps.smpWhy", { a: MARK, b: MARK }), [
        <span key="a" className="font-mono text-xs">
          Connect
        </span>,
        <span key="b" className="font-mono text-xs">
          Terminal
        </span>,
      ]),
      ...smp,
      docs: SMP_DOCS,
    },
  ];

  const copy = (key: string, text: string) => {
    // Feedback first: the write can hang where the webview withholds the
    // clipboard, and a Copy button that never answers reads as broken.
    setCopied(key);
    window.setTimeout(
      () => setCopied((current) => (current === key ? null : current)),
      1400,
    );
    writeClipboard(text);
  };

  return (
    <div className="border-t border-base-300 pt-4">
      <h3 className="text-base font-semibold">
        <FlipText>{t("deps.title")}</FlipText>
      </h3>
      <p className="mt-1 text-xs text-base-content/60">
        <FlipText>{t("deps.lead")}</FlipText>
      </p>

      <div className="mt-3 rounded-box border border-base-300/60 bg-base-200/60 px-3 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-xs text-base-content/60">
            <span
              className="inline-block size-1.5 rounded-full bg-success"
              aria-hidden="true"
            />
            <FlipText>{t("deps.detected")}</FlipText>{" "}
            <strong className="font-semibold text-base-content">
              {detectedLabel}
            </strong>
          </span>
          <span className="flex flex-wrap items-center gap-2 whitespace-nowrap text-xs text-base-content/60">
            <FlipText>{t("deps.installFor")}</FlipText>
            <select
              className="select select-bordered select-sm"
              aria-label={t("deps.osLabel")}
              value={osKey}
              onChange={(event) => setOverride(event.target.value as OsKey)}
            >
              {OS_ORDER.map((key) => (
                <option key={key} value={key}>
                  {INSTALL[key].label}
                </option>
              ))}
            </select>
          </span>
        </div>

        {/* The install verdict sits with the machine it describes; below this
            strip the card only explains and offers, it never grades. A plain
            checkbox and words: the chip box was tighter than its own label. */}
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          {!deps && !unavailable && (
            <span className="loading loading-spinner loading-xs" />
          )}
          {deps && (
            <>
              <span className="flex items-center gap-1.5 text-xs text-base-content/80">
                <Icon
                  name={deps.aws_cli.installed ? "checkSquare" : "square"}
                  className={`size-3.5 ${
                    deps.aws_cli.installed ? "text-success" : "text-warning"
                  }`}
                />
                AWS CLI
                <FlipText>
                  {deps.aws_cli.installed
                    ? deps.aws_cli.version
                      ? ` · v${deps.aws_cli.version}`
                      : t("deps.installed")
                    : t("deps.notInstalled")}
                </FlipText>
              </span>
              <span className="flex items-center gap-1.5 text-xs text-base-content/80">
                <Icon
                  name={deps.ssm_plugin.installed ? "checkSquare" : "square"}
                  className={`size-3.5 ${
                    deps.ssm_plugin.installed ? "text-success" : "text-warning"
                  }`}
                />
                SSM plugin
                <FlipText>
                  {deps.ssm_plugin.installed
                    ? t("deps.installed")
                    : t("deps.notInstalled")}
                </FlipText>
              </span>
            </>
          )}
          {unavailable && (
            <span className="text-xs text-base-content/60">
              <FlipText>{t("deps.statusUnavailable")}</FlipText>
            </span>
          )}
        </div>
      </div>

      <details
        open={steps.open}
        className={`mt-3 collapse collapse-arrow${
          steps.closing ? " is-closing" : ""
        }`}
      >
        <summary
          className="collapse-title min-h-0 py-2 text-xs font-medium"
          onClick={(event) => {
            event.preventDefault();
            steps.toggle();
          }}
        >
          <FlipText>{t("deps.steps")}</FlipText>
        </summary>
        <div className="collapse-content px-0 pb-0">
      {rows.map((row, index) => (
        <div
          key={row.key}
          className={`flex flex-col gap-2 py-4 ${
            index > 0 ? "border-t border-base-300/60" : ""
          }`}
        >
          <div>
            <div className="text-sm font-semibold">{row.name}</div>
            <p className="mt-0.5 text-xs text-base-content/60">
              <FlipText>{row.why}</FlipText>
            </p>
          </div>

          <div className="flex items-start gap-2 rounded-box border border-base-300/60 bg-base-200/60 px-3 py-2">
            <pre className="min-w-0 flex-1 whitespace-pre-wrap break-all font-mono text-xs leading-relaxed text-base-content/80">
              {row.cmd.split("\n").map((line, lineIndex) => (
                <Fragment key={lineIndex}>
                  {lineIndex > 0 && "\n"}
                  <span className="select-none text-base-content/55">$ </span>
                  {line}
                </Fragment>
              ))}
            </pre>
            <button
              type="button"
              className={`btn btn-xs shrink-0${
                copied === row.key ? " is-copied" : ""
              }`}
              onClick={() => void copy(row.key, row.cmd)}
            >
              {copied === row.key ? (
                t("action.copied")
              ) : (
                <>
                  <Icon name="copy" className="size-3" />
                  <FlipText>{t("action.copy")}</FlipText>
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-primary btn-xs"
              onClick={() => onRequestOpen(row.url)}
            >
              <Icon name="externalLink" className="size-3" />
              <FlipText>{t(row.label)}</FlipText>
            </button>
            <button
              type="button"
              className="link text-xs text-base-content/60 hover:text-primary"
              onClick={() => onRequestOpen(row.docs)}
            >
              <FlipText>{t("deps.installGuide")}</FlipText>
            </button>
          </div>

          {row.foot && (
            <p className="text-[11px] text-base-content/60">
              <FlipText>{t(row.foot)}</FlipText>
            </p>
          )}
        </div>
      ))}

        </div>
      </details>

      <p className="mt-1 text-[11px] text-base-content/60">
        <FlipText>
          {withNodes(t("deps.pathFoot", { path: MARK }), [
            <span key="path" className="font-mono">
              PATH
            </span>,
          ])}
        </FlipText>
      </p>
    </div>
  );
}

function NoProfiles({ env, onReload }: { env: AwsEnv | null; onReload: () => void }) {
  const { t } = useI18n();

  return (
    <div className="py-6 text-center">
      <Icon
        name="alertTriangle"
        className="mx-auto size-8 text-base-content/55"
      />
      <p className="mt-3 text-sm font-medium">
        <FlipText>{t("none.title")}</FlipText>
      </p>
      <p className="mt-1 text-xs text-base-content/60">
        <FlipText>
          {withNodes(t("none.body", { a: MARK, b: MARK }), [
            <span key="a" className="font-mono">
              aws configure
            </span>,
            <span key="b" className="font-mono">
              aws configure sso
            </span>,
          ])}
        </FlipText>
      </p>
      {env && (
        <p className="mt-2 font-mono text-xs text-base-content/60">
          {env.config_path}
        </p>
      )}
      <button type="button" className="btn btn-sm mt-4" onClick={onReload}>
        <Icon name="refresh" className="size-3.5" />
        <FlipText>{t("action.reload")}</FlipText>
      </button>
    </div>
  );
}
