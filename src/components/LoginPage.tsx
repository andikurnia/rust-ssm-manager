import { Fragment, useEffect, useState, type ReactNode } from "react";

import {
  dependencyInfo,
  openUrl,
  type AwsEnv,
  type DependencyInfo,
  type Profile,
  type ProfileCheck,
} from "../api";
import { MARK, useI18n, withNodes } from "../i18n";
import type { MsgKey } from "../locales/en";
import { Icon, ProfileMenu, localizeNotes, useDisclosure } from "./Chrome";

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
}) {
  const { t, lang, setLang } = useI18n();

  return (
    <div className="login-shell bg-base-100 text-base-content">
      {/* Left rail: identity and session state. The main navbar lives behind
          the auth gate and must not be reachable without a session. */}
      <aside className="login-rail">
        <div className="rail-brand flex items-center gap-3">
          <img
            src="/logo.svg"
            alt=""
            className="size-12 shrink-0"
            width={48}
            height={48}
          />
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight">
              SSM Manager
            </h1>
            <p className="text-sm text-base-content/80">
              {t("brand.tagline")}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <span className="micro">{t("rail.profile")}</span>
          <ProfileMenu
            profiles={profiles}
            selected={selected}
            onSelect={onSelect}
          />
          {profile && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-sm font-medium">
                {profile.name}
              </span>
              <span className="badge badge-outline badge-xs">
                {t(`kind.${profile.kind}`)}
              </span>
            </div>
          )}
          {profile && profile.account_id && (
            <span className="font-mono text-xs text-base-content/60">
              {profile.account_id}
            </span>
          )}
          {profile && (
            <div className="flex items-start gap-2 text-xs text-base-content/80">
              {check ? (
                <>
                  <span
                    className={`mt-1 inline-block size-2 shrink-0 rounded-full ${
                      check.ready ? "bg-success" : "bg-warning"
                    }`}
                    aria-hidden="true"
                  />
                  <span>{check.headline}</span>
                </>
              ) : (
                !error && (
                  <span className="flex items-center gap-2 text-base-content/60">
                    <span className="loading loading-spinner loading-xs" />
                    {t("login.checking")}
                  </span>
                )
              )}
            </div>
          )}
        </div>

        {/* The language is settable before the first session: the OS default
            may still be wrong for this machine, and nothing else in the
            login rail offers a way out. */}
        <div className="flex flex-col gap-1.5">
          <span className="micro">{t("pref.language")}</span>
          <div className="flex gap-1">
            <button
              type="button"
              className={`btn btn-xs flex-1 ${lang === "en" ? "theme-on" : ""}`}
              aria-pressed={lang === "en"}
              onClick={() => setLang("en")}
            >
              EN
            </button>
            <button
              type="button"
              className={`btn btn-xs flex-1 ${lang === "ja" ? "theme-on" : ""}`}
              aria-pressed={lang === "ja"}
              onClick={() => setLang("ja")}
            >
              日本語
            </button>
          </div>
        </div>

        <p className="login-foot text-xs text-base-content/80">
          {env
            ? withNodes(t("login.credsFootPath", { path: MARK }), [
                <span key="path" className="font-mono">
                  {env.config_path}
                </span>,
              ])
            : t("login.credsFoot")}
        </p>
      </aside>

      {/* Right plane: everything that acts. */}
      <main className="login-plane">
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
                    {t("action.retry")}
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
            <span>{t("login.loadingProfiles")}</span>
          </div>
        )}

        {profiles && profiles.length === 0 && (
          <NoProfiles env={env} onReload={onRefresh} />
        )}

        {profile && check && (
          <div className="flex flex-col gap-4">
            {check.notes.length > 0 && (
              <ul className="ml-4 list-disc space-y-1 text-sm text-base-content/70">
                {check.notes.map((note) => (
                  <li key={note}>{localizeNotes(note, lang)}</li>
                ))}
              </ul>
            )}

            {check.sign_in_steps.length > 0 && (
              <ol className="space-y-2 text-sm">
                {check.sign_in_steps.map((step, index) => (
                  <li key={step} className="flex gap-2">
                    <span className="badge badge-ghost badge-xs mt-0.5 shrink-0 font-mono">
                      {index + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-base-300 pt-4">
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
                    {t("action.refresh")}
                  </>
                )}
              </button>
              {check.launch_command && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={onSignIn}
                >
                  <Icon name="terminal" className="size-4" />
                  {t("action.signIn")}
                </button>
              )}
            </div>
          </div>
        )}

        <DependenciesCard refreshNonce={refreshNonce} />
      </main>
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
function DependenciesCard({ refreshNonce }: { refreshNonce: number }) {
  const { t } = useI18n();
  const [deps, setDeps] = useState<DependencyInfo | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [override, setOverride] = useState<OsKey | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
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
    const fallback = () => {
      // The webview can deny the async clipboard; select-and-copy still works.
      const area = document.createElement("textarea");
      area.value = text;
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
      } catch {
        /* nothing else to try */
      }
      area.remove();
    };

    // Feedback first: the write below can hang (no clipboard permission in
    // some webviews), and a Copy button that never answers reads as broken.
    setCopied(key);
    window.setTimeout(
      () => setCopied((current) => (current === key ? null : current)),
      1400,
    );

    if (!navigator.clipboard) {
      fallback();
      return;
    }

    const write = navigator.clipboard.writeText(text).then(() => true);
    // If the promise settles (resolved or rejected) we know the outcome;
    // if it never answers, take the synchronous fallback anyway.
    Promise.race([
      write,
      new Promise<boolean>((resolve) =>
        window.setTimeout(() => resolve(false), 300),
      ),
    ])
      .then((wrote) => {
        if (!wrote) fallback();
      })
      .catch(fallback);
  };

  const open = (url: string) => {
    setLinkError(null);
    void openUrl(url).catch((cause) => setLinkError(String(cause)));
  };

  return (
    <div className="border-t border-base-300 pt-5">
      <h3 className="text-base font-semibold">{t("deps.title")}</h3>
      <p className="mt-1 text-xs text-base-content/60">{t("deps.lead")}</p>

      <div className="mt-3 rounded-box border border-base-300/60 bg-base-200/60 px-3 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-xs text-base-content/60">
            <span
              className="inline-block size-1.5 rounded-full bg-success"
              aria-hidden="true"
            />
            {t("deps.detected")}{" "}
            <strong className="font-semibold text-base-content">
              {detectedLabel}
            </strong>
          </span>
          <span className="flex flex-wrap items-center gap-2 whitespace-nowrap text-xs text-base-content/60">
            {t("deps.installFor")}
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
                {deps.aws_cli.installed
                  ? deps.aws_cli.version
                    ? ` · v${deps.aws_cli.version}`
                    : t("deps.installed")
                  : t("deps.notInstalled")}
              </span>
              <span className="flex items-center gap-1.5 text-xs text-base-content/80">
                <Icon
                  name={deps.ssm_plugin.installed ? "checkSquare" : "square"}
                  className={`size-3.5 ${
                    deps.ssm_plugin.installed ? "text-success" : "text-warning"
                  }`}
                />
                SSM plugin
                {deps.ssm_plugin.installed
                  ? t("deps.installed")
                  : t("deps.notInstalled")}
              </span>
            </>
          )}
          {unavailable && (
            <span className="text-xs text-base-content/60">
              {t("deps.statusUnavailable")}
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
          {t("deps.steps")}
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
            <p className="mt-0.5 text-xs text-base-content/60">{row.why}</p>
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
                  {t("action.copy")}
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-primary btn-xs"
              onClick={() => open(row.url)}
            >
              <Icon name="externalLink" className="size-3" />
              {t(row.label)}
            </button>
            <button
              type="button"
              className="link text-xs text-base-content/60 hover:text-primary"
              onClick={() => open(row.docs)}
            >
              {t("deps.installGuide")}
            </button>
          </div>

          {row.foot && (
            <p className="text-[11px] text-base-content/60">{t(row.foot)}</p>
          )}
        </div>
      ))}

      {linkError && (
        <div
          role="alert"
          className="alert alert-error alert-soft mt-3 text-xs"
        >
          <span>{linkError}</span>
        </div>
      )}
        </div>
      </details>

      <p className="mt-1 text-[11px] text-base-content/60">
        {withNodes(t("deps.pathFoot", { path: MARK }), [
          <span key="path" className="font-mono">
            PATH
          </span>,
        ])}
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
      <p className="mt-3 text-sm font-medium">{t("none.title")}</p>
      <p className="mt-1 text-xs text-base-content/60">
        {withNodes(t("none.body", { a: MARK, b: MARK }), [
          <span key="a" className="font-mono">
            aws configure
          </span>,
          <span key="b" className="font-mono">
            aws configure sso
          </span>,
        ])}
      </p>
      {env && (
        <p className="mt-2 font-mono text-xs text-base-content/60">
          {env.config_path}
        </p>
      )}
      <button type="button" className="btn btn-sm mt-4" onClick={onReload}>
        <Icon name="refresh" className="size-3.5" />
        {t("action.reload")}
      </button>
    </div>
  );
}
