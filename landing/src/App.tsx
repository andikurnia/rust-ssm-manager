import { useEffect, useRef, useState, lazy, Suspense } from "react";

import FeatureExplorer from "./FeatureExplorer";
import { useI18n, useT, type Lang } from "./i18n";
import { GitHubIcon } from "./icons";
import type { MsgKey } from "./locales/en";

// Both heavy sections (the player and the WebGL mark) ship as separate
// chunks; the shell paints with a static mark and a named loading state.
const Reel = lazy(() => import("./Reel"));
const LogoScene = lazy(() => import("./LogoScene"));

type LandingTheme = "dark" | "light";

const THEME_KEY = "ssm-landing-theme";

/** The shipped languages, each label naming itself in its own tongue —
 *  which is also why they are never translated. */
const LANG_LABELS: Record<Lang, string> = {
  en: "EN",
  ja: "日本語",
  zh: "简体中文",
};
const LANG_ORDER: Lang[] = ["en", "ja", "zh"];
const PAYPAL_DARK = "./assets/paypal-donate.png";
// Derived from the dark plate: achromatic pixels inverted, blue mark kept.
const PAYPAL_LIGHT = "./assets/paypal-donate-light.png";

/** PayPal's donate graphic per skin: their black plate on graphite, the
 *  inverted white plate on paper. Same 646x250 asset shape, no layout shift. */
function DonateButton({ theme }: { theme: LandingTheme }) {
  const t = useT();

  return (
    <a
      className="paybtn"
      href="https://paypal.me/andikurnia"
      target="_blank"
      rel="noopener"
    >
      <img
        src={theme === "light" ? PAYPAL_LIGHT : PAYPAL_DARK}
        alt={t("donate.alt")}
        width="646"
        height="250"
      />
    </a>
  );
}

const RELEASES = "https://github.com/andikurnia/rust-ssm-manager/releases";
const RELEASES_LATEST = `${RELEASES}/latest`;
const RELEASES_API =
  "https://api.github.com/repos/andikurnia/rust-ssm-manager/releases/latest";

/** One artifact on the release: its label and which asset name it matches. */
type PackageAsset = {
  /** Shown as the link text — a file extension, e.g. ".deb". */
  ext: string;
  /** Matches the asset's file name on the latest release. */
  re: RegExp;
};

/** What each platform downloads, per processor. OS names, extensions, and
 *  the architecture tokens are literal — they are product names and machine
 *  values; `cpu` is the human name for the architecture. The regexes pin the
 *  architecture so an arm64 row can never claim the x86_64 asset (or the
 *  other way round). Rows render as plain text until the release API hands
 *  over the real asset URLs, and stay plain for any asset that is not on the
 *  release (a missing flatpak, say). */
const PACKAGES: {
  platform: string;
  arch: string;
  cpu: string;
  assets: PackageAsset[];
}[] = [
  {
    platform: "Linux",
    arch: "x86_64",
    cpu: "Intel / AMD",
    assets: [
      { ext: ".deb", re: /amd64.*\.deb$/ },
      { ext: ".rpm", re: /x86_64.*\.rpm$/ },
      { ext: ".AppImage", re: /amd64.*\.appimage$/i },
      { ext: ".flatpak", re: /x86_64.*\.flatpak$/i },
    ],
  },
  {
    platform: "Linux",
    arch: "arm64",
    cpu: "64-bit ARM",
    assets: [
      { ext: ".deb", re: /arm64.*\.deb$/ },
      { ext: ".rpm", re: /aarch64.*\.rpm$/ },
      { ext: ".AppImage", re: /(arm64|aarch64).*\.appimage$/i },
    ],
  },
  {
    platform: "Windows",
    arch: "x86_64",
    cpu: "Intel / AMD",
    assets: [
      { ext: ".exe", re: /x64.*\.exe$/i },
      { ext: ".msi", re: /x64.*\.msi$/i },
    ],
  },
  {
    platform: "Windows",
    arch: "arm64",
    cpu: "64-bit ARM",
    assets: [
      { ext: ".exe", re: /(arm64|aarch64).*\.exe$/i },
      { ext: ".msi", re: /(arm64|aarch64).*\.msi$/i },
    ],
  },
  {
    platform: "macOS",
    arch: "arm64",
    cpu: "Apple Silicon",
    assets: [{ ext: ".dmg", re: /aarch64.*\.dmg$/i }],
  },
];

/** The session loop, in order; the copy itself lives in `locales/`. */
const WORKFLOW: { title: MsgKey; line: MsgKey }[] = [
  { title: "workflow.1.title", line: "workflow.1.line" },
  { title: "workflow.2.title", line: "workflow.2.line" },
  { title: "workflow.3.title", line: "workflow.3.line" },
  { title: "workflow.4.title", line: "workflow.4.line" },
];

/** The theme switch as a reveal: the new skin wipes out from the button
 *  that asked for it. Browsers without the View Transitions API — and
 *  visitors who prefer reduced motion — take the instant swap instead. */
function revealTheme(origin: HTMLElement, apply: () => void) {
  const doc = document as Document & {
    startViewTransition?: (update: () => void) => {
      ready: Promise<void>;
      finished: Promise<void>;
    };
  };
  const rect = origin.getBoundingClientRect();
  const root = document.documentElement;
  root.style.setProperty("--theme-x", `${rect.left + rect.width / 2}px`);
  root.style.setProperty("--theme-y", `${rect.top + rect.height / 2}px`);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!doc.startViewTransition || reduced) {
    apply();
    return;
  }
  const transition = doc.startViewTransition(apply);
  // Switching again mid-wipe skips the first transition; neither a skip nor
  // an empty snapshot should surface as an unhandled rejection.
  transition.ready.catch(() => {});
  transition.finished.catch(() => {});
}

type ReleaseAsset = { name: string; url: string };
type Release = { tag: string; assets: ReleaseAsset[] };

/** The published release: its tag feeds the hero label, its assets turn the
 *  install rows into direct downloads. The stamped manifest version stands in
 *  for the tag until the API answers, and stays when it never does (offline,
 *  rate limited): a label, never a broken state. The rows render as plain
 *  text while nothing is known. */
function useLatestRelease(): Release | null {
  const [release, setRelease] = useState<Release | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(RELEASES_API);
        if (!res.ok) return;
        const data = (await res.json()) as {
          tag_name?: unknown;
          assets?: unknown;
        };
        if (cancelled || typeof data.tag_name !== "string") return;
        const assets: ReleaseAsset[] = Array.isArray(data.assets)
          ? data.assets
              .map((asset) => {
                const item = asset as {
                  name?: unknown;
                  browser_download_url?: unknown;
                };
                return typeof item.name === "string" &&
                  typeof item.browser_download_url === "string"
                  ? { name: item.name, url: item.browser_download_url }
                  : null;
              })
              .filter((asset): asset is ReleaseAsset => asset !== null)
          : [];
        setRelease({ tag: data.tag_name, assets });
      } catch {
        /* the fallback label and the plain rows stand */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return release;
}

export default function App() {
  const { t, lang, setLang } = useI18n();
  const [paused, setPaused] = useState(() =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const release = useLatestRelease();
  const latestRelease = release?.tag ?? __FALLBACK_VERSION__;
  // Applied during the initializer so a saved "light" never flashes dark.
  const [theme, setTheme] = useState<LandingTheme>(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(THEME_KEY);
    } catch {
      /* no storage, default stands */
    }
    const chosen =
      saved === "light" || saved === "dark" ? (saved as LandingTheme) : "dark";
    document.documentElement.dataset.theme = chosen;
    return chosen;
  });
  /** The header button that asked for the last switch; feeds the reveal. */
  const themeOrigin = useRef<HTMLElement | null>(null);

  // The switcher writes the theme onto <html> so daisyUI's per-theme blocks
  // take over, remembers the choice across launches, and — when the change
  // came from a click — wipes the new skin out from that button. The write
  // lives inside the View Transition so the old snapshot never sees it.
  useEffect(() => {
    const origin = themeOrigin.current;
    themeOrigin.current = null;
    const apply = () => {
      document.documentElement.dataset.theme = theme;
    };
    if (origin) revealTheme(origin, apply);
    else apply();
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* session keeps the choice */
    }
  }, [theme]);

  // Sparse, section-level reveals: each block enters when it reaches the
  // viewport, never a per-element cascade.
  useEffect(() => {
    const targets = document.querySelectorAll<HTMLElement>(".reveal");
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.18 },
    );
    targets.forEach((target) => observer.observe(target));

    // Warm both screenshots before the reel mounts so it never shows an empty
    // frame waiting on the network.
    ["./assets/app-main.png", "./assets/app-login.png"].forEach((src) => {
      const image = new Image();
      image.src = src;
    });

    return () => observer.disconnect();
  }, []);

  return (
    <>
      <header className="border-b border-base-300">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-x-4 gap-y-2 px-6 py-4">
          <a className="flex items-center gap-3" href="#top">
            <img src="./logo.svg" alt="" width="28" height="28" />
            <strong className="text-[15px] font-semibold">SSM Manager</strong>
          </a>
          <nav
            aria-label={t("nav.sections")}
            className="flex gap-4 max-[640px]:order-last max-[640px]:basis-full"
          >
            <a
              className="text-[13.5px] text-base-content/65 transition-colors hover:text-primary hover:no-underline"
              href="#workflow"
            >
              {t("nav.workflow")}
            </a>
            <a
              className="text-[13.5px] text-base-content/65 transition-colors hover:text-primary hover:no-underline"
              href="#features"
            >
              {t("nav.features")}
            </a>
            <a
              className="text-[13.5px] text-base-content/65 transition-colors hover:text-primary hover:no-underline"
              href="#run"
            >
              {t("nav.run")}
            </a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <div
              className="join join-sm theme-seg"
              role="group"
              aria-label={t("theme.group")}
            >
              <button
                type="button"
                className={`join-item btn btn-sm h-9 w-9 max-[640px]:h-11 max-[640px]:w-11${theme === "dark" ? " btn-active" : ""}`}
                aria-pressed={theme === "dark"}
                aria-label={t("theme.dark")}
                title={t("theme.dark")}
                onClick={(event) => {
                  themeOrigin.current = event.currentTarget;
                  setTheme("dark");
                }}
              >
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z" />
                </svg>
              </button>
              <button
                type="button"
                className={`join-item btn btn-sm h-9 w-9 max-[640px]:h-11 max-[640px]:w-11${theme === "light" ? " btn-active" : ""}`}
                aria-pressed={theme === "light"}
                aria-label={t("theme.light")}
                title={t("theme.light")}
                onClick={(event) => {
                  themeOrigin.current = event.currentTarget;
                  setTheme("light");
                }}
              >
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8" />
                  <path d="M12 2v2M12 20v2M4 12H2M22 12h-2M6.34 6.34l-1.41 1.41M17.66 17.66l1.41 1.41M6.34 17.66l-1.41-1.41M19.07 4.93l-1.41 1.41" />
                </svg>
              </button>
            </div>
            {/* One trigger naming the current tongue, with the three choices
                below it — the header stays one row whatever ships next. */}
            <div className="dropdown dropdown-end lang-seg">
              <div
                tabIndex={0}
                role="button"
                className="btn btn-sm h-9 w-28 justify-between gap-1.5 px-3 max-[640px]:h-11"
                title={t("lang.group")}
              >
                {LANG_LABELS[lang]}
                <svg
                  className="h-3.5 w-3.5 opacity-60"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </div>
              <ul
                tabIndex={0}
                className="menu dropdown-content z-50 mt-2 w-36 rounded-box bg-base-200 p-1 shadow-lg"
                aria-label={t("lang.group")}
              >
                {LANG_ORDER.map((code) => (
                  <li key={code}>
                    <button
                      type="button"
                      className={code === lang ? "menu-active" : undefined}
                      aria-pressed={code === lang}
                      onClick={(event) => {
                        setLang(code);
                        // Focus-based dropdown: leaving the trigger closes it.
                        event.currentTarget.blur();
                      }}
                    >
                      {LANG_LABELS[code]}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <a
              className="btn btn-outline btn-sm gap-2 h-9 max-[640px]:h-11"
              href="https://github.com/andikurnia/rust-ssm-manager"
              target="_blank"
              rel="noopener"
            >
              <GitHubIcon />
              {t("nav.github")}
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1120px] px-6">
        <section
          id="top"
          className="grid grid-cols-[minmax(0,6fr)_minmax(0,5fr)] items-center gap-12 pt-16 pb-13 max-[900px]:grid-cols-1 max-[900px]:gap-8 max-[900px]:pt-12 max-[900px]:pb-10"
        >
          <div>
            <h1
              className="rise mb-2.5 flex items-baseline gap-[0.28em] text-[clamp(38px,6vw,58px)] font-[680] leading-[1.06] tracking-[-0.025em]"
              style={{ animationDelay: "0ms" }}
            >
              <span className="prompt-caret" aria-hidden="true">
                &gt;
              </span>
              SSM Manager
            </h1>
            <p
              className="rise mb-3.5 text-lg font-[550] text-primary"
              style={{ animationDelay: "70ms" }}
            >
              {t("hero.tagline")}
            </p>
            <p
              className="rise mb-6.5 max-w-[46ch] text-[15.5px]"
              style={{ animationDelay: "140ms" }}
            >
              {t("hero.body")}
            </p>
            <div
              className="rise flex flex-wrap items-center gap-3"
              style={{ animationDelay: "210ms" }}
            >
              <a
                className="btn btn-primary gap-2"
                href={RELEASES_LATEST}
                target="_blank"
                rel="noopener"
              >
                <GitHubIcon />
                {t("hero.download", { version: latestRelease })}
              </a>
              <DonateButton theme={theme} />
            </div>
          </div>
          <div className="stage-wrap rise" style={{ animationDelay: "120ms" }}>
            <Suspense
              fallback={
                <div className="stage">
                  <img src="./logo.svg" alt="" style={{ width: "100%", height: "100%" }} />
                </div>
              }
            >
              <LogoScene paused={paused} />
            </Suspense>
          </div>
        </section>

        <section
          className="reveal border-t border-base-300 py-10 scroll-mt-6"
          id="workflow"
        >
          <h2 className="mb-1.5 text-[23px] font-[620] tracking-[-0.01em]">
            {t("workflow.title")}
          </h2>
          <p className="mb-5 max-w-[62ch] text-base-content/70">
            {t("workflow.lead")}
          </p>
          <ol className="workflow">
            {WORKFLOW.map((step, index) => (
              <li key={step.title}>
                <span className="step-num">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div>
                  <h3 className="mb-1 text-[15px] font-semibold">
                    {t(step.title)}
                  </h3>
                  <p className="m-0 text-[13.5px] leading-[1.55] text-base-content/70">
                    {t(step.line)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="reveal border-t border-base-300 py-10 scroll-mt-6">
          <h2 className="mb-1.5 text-[23px] font-[620] tracking-[-0.01em]">
            {t("reel.title")}
          </h2>
          <p className="mb-5 max-w-[62ch] text-base-content/70">
            {t("reel.lead")}
          </p>
          <Suspense fallback={<div className="showcase-frame reel-fallback">{t("reel.loading")}</div>}>
            <Reel paused={paused} onToggle={() => setPaused((value) => !value)} />
          </Suspense>
        </section>

        <section
          className="reveal border-t border-base-300 py-10 scroll-mt-6"
          id="features"
        >
          <h2 className="mb-1.5 text-[23px] font-[620] tracking-[-0.01em]">
            {t("features.title")}
          </h2>
          <p className="mb-5 max-w-[62ch] text-base-content/70">
            {t("features.lead")}
          </p>
          <FeatureExplorer />
        </section>

        <section
          className="reveal border-t border-base-300 py-10 scroll-mt-6"
          id="run"
        >
          <h2 className="mb-1.5 text-[23px] font-[620] tracking-[-0.01em]">
            {t("run.title")}
          </h2>
          <p className="mb-5 max-w-[62ch] text-base-content/70">
            {t("run.lead")}
          </p>
          <a
            className="btn btn-primary gap-2"
            href={RELEASES}
            target="_blank"
            rel="noopener"
          >
            <GitHubIcon />
            {t("run.download")}
          </a>
          <dl className="mt-6 flex max-w-[640px] flex-col">
            {PACKAGES.map((row) => (
              <div
                key={`${row.platform}-${row.arch}`}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-t border-base-300 py-2.5 text-[13.5px]"
              >
                <dt className="flex flex-wrap items-baseline gap-x-2">
                  <span>{`${row.platform} · ${row.arch}`}</span>
                  <span className="text-[12.5px] text-base-content/50">
                    {row.cpu}
                  </span>
                </dt>
                <dd className="flex flex-wrap items-baseline gap-x-3 font-mono text-[13px] text-base-content/75">
                  {row.assets.map((asset) => {
                    const found = release?.assets.find((candidate) =>
                      asset.re.test(candidate.name),
                    );
                    const key = asset.ext;
                    const name = t("run.dlAria", {
                      pkg: asset.ext,
                      platform: `${row.platform} · ${row.arch}`,
                    });
                    return found ? (
                      <a
                        key={key}
                        href={found.url}
                        title={name}
                        aria-label={name}
                        className="text-base-content/75 hover:text-primary hover:underline"
                      >
                        {asset.ext}
                      </a>
                    ) : (
                      <span key={key}>{asset.ext}</span>
                    );
                  })}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section
          className="reveal flex flex-wrap items-center gap-4.5 border-t border-base-300 py-10 scroll-mt-6 max-[640px]:gap-4"
          id="support"
        >
          <p className="m-0 max-w-[58ch] text-base-content/70">
            {t("support.body")}
          </p>
          <div className="ml-auto max-[640px]:ml-0 max-[640px]:w-full">
            <DonateButton theme={theme} />
          </div>
        </section>
      </main>

      <footer className="mt-6 border-t border-base-300">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-3 px-6 py-6 text-[13px] text-base-content/60">
          <img src="./logo.svg" alt="" width="20" height="20" />
          <span>SSM Manager</span>
          <span className="ml-auto" />
          <a
            className="inline-flex items-center gap-1.5 hover:text-primary"
            href="https://github.com/andikurnia/rust-ssm-manager"
            target="_blank"
            rel="noopener"
          >
            <GitHubIcon />
            andikurnia/rust-ssm-manager
          </a>
        </div>
      </footer>
    </>
  );
}
