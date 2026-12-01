import { useEffect, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";

import LogoScene from "./LogoScene";
import Showcase from "./Showcase";
import FeatureExplorer from "./FeatureExplorer";
import { GitHubIcon } from "./icons";

type LandingTheme = "dark" | "light";

const THEME_KEY = "ssm-landing-theme";
const PAYPAL_DARK = "./assets/paypal-donate.png";
// Derived from the dark plate: achromatic pixels inverted, blue mark kept.
const PAYPAL_LIGHT = "./assets/paypal-donate-light.png";

/** PayPal's donate graphic per skin: their black plate on graphite, the
 *  inverted white plate on paper. Same 646x250 asset shape, no layout shift. */
function DonateButton({ theme }: { theme: LandingTheme }) {
  return (
    <a
      className="paybtn"
      href="https://paypal.me/andikurnia"
      target="_blank"
      rel="noopener"
    >
      <img
        src={theme === "light" ? PAYPAL_LIGHT : PAYPAL_DARK}
        alt="Donate with PayPal"
        width="646"
        height="250"
      />
    </a>
  );
}

const COMMAND = [
  "git clone https://github.com/andikurnia/rust-ssm-manager.git",
  "cd rust-ssm-manager",
  "pnpm install",
  "pnpm tauri dev",
].join("\n");

/** The session loop, in order. */
const WORKFLOW = [
  {
    title: "Select a profile",
    line: "Readiness and token expiry are read from your AWS CLI cache.",
  },
  {
    title: "Sign in if needed",
    line: "The command runs in an in-app terminal; the list reloads when it exits.",
  },
  {
    title: "Find the instance",
    line: "Search by id, hostname, or IP, then narrow by tag.",
  },
  {
    title: "Open the session",
    line: "Connect here, or hand the session to your terminal.",
  },
] as const;

export default function App() {
  const playerRef = useRef<PlayerRef>(null);
  const [paused, setPaused] = useState(() =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [copied, setCopied] = useState(false);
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

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* session keeps the choice */
    }
  }, [theme]);

  // One toggle drives both moving parts: the reel and the 3D mark.
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    if (paused) player.pause();
    else player.play();
  }, [paused]);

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

  const copyCommand = () => {
    const done = () => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(COMMAND).then(done).catch(done);
    } else {
      const area = document.createElement("textarea");
      area.value = COMMAND;
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
      } catch {
        /* nothing else to try */
      }
      area.remove();
      done();
    }
  };

  return (
    <>
      <header>
        <div className="wrap bar">
          <img src="./logo.svg" alt="SSM Manager logo" width="28" height="28" />
          <strong>SSM Manager</strong>
          <nav aria-label="Sections">
            <a href="#workflow">Workflow</a>
            <a href="#features">Features</a>
            <a href="#run">Run it</a>
          </nav>
          <div className="theme-switch" role="group" aria-label="Color theme">
            <button
              type="button"
              className={theme === "dark" ? "on" : undefined}
              aria-pressed={theme === "dark"}
              aria-label="Dark theme"
              title="Dark theme"
              onClick={() => setTheme("dark")}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z" />
              </svg>
            </button>
            <button
              type="button"
              className={theme === "light" ? "on" : undefined}
              aria-pressed={theme === "light"}
              aria-label="Light theme"
              title="Light theme"
              onClick={() => setTheme("light")}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8" />
                <path d="M12 2v2M12 20v2M4 12H2M22 12h-2M6.34 6.34l-1.41 1.41M17.66 17.66l1.41 1.41M6.34 17.66l-1.41-1.41M19.07 4.93l-1.41 1.41" />
              </svg>
            </button>
          </div>
          <span className="spacer" />
          <a
            className="ghost"
            href="https://github.com/andikurnia/rust-ssm-manager"
            target="_blank"
            rel="noopener"
          >
            <GitHubIcon />
            GitHub
          </a>
        </div>
      </header>

      <main className="wrap">
        <section className="hero">
          <div>
            <h1 className="rise" style={{ animationDelay: "0ms" }}>
              SSM Manager
            </h1>
            <p className="tagline rise" style={{ animationDelay: "70ms" }}>
              AWS SSM sessions without the CLI
            </p>
            <p className="lead rise" style={{ animationDelay: "140ms" }}>
              A desktop window for opening Session Manager shells: it tells you
              when a profile is ready before you touch a terminal, runs sign-in
              and sessions inside the app, and finds any managed instance worth
              connecting to.
            </p>
            <div className="actions rise" style={{ animationDelay: "210ms" }}>
              <a
                className="btn primary"
                href="https://github.com/andikurnia/rust-ssm-manager"
                target="_blank"
                rel="noopener"
              >
                <GitHubIcon />
                View on GitHub
              </a>
              <DonateButton theme={theme} />
            </div>
          </div>
          <div className="stage-wrap rise" style={{ animationDelay: "120ms" }}>
            <LogoScene paused={paused} />
          </div>
        </section>

        <section className="section reveal" id="workflow">
          <div className="section-head">
            <h2>One session, four moves</h2>
            <p className="intro muted">
              From profile to shell without opening a terminal to get there.
            </p>
          </div>
          <ol className="workflow">
            {WORKFLOW.map((step, index) => (
              <li key={step.title}>
                <span className="step-num">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div>
                  <h3>{step.title}</h3>
                  <p className="muted">{step.line}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="section reveal">
          <div className="section-head">
            <h2>Inside the window</h2>
            <p className="intro muted">
              Status, search, and setup, in that order.
            </p>
          </div>
          <div className="showcase-frame">
            <Player
              ref={playerRef}
              component={Showcase}
              durationInFrames={330}
              fps={30}
              compositionWidth={1600}
              compositionHeight={900}
              autoPlay={!paused}
              loop
              muted
              controls={false}
              style={{ width: "100%", aspectRatio: "16 / 9" }}
            />
          </div>
          <div className="reel-controls">
            <button
              type="button"
              className="btn small"
              aria-pressed={paused}
              onClick={() => setPaused((value) => !value)}
            >
              {paused ? "Play animation" : "Pause animation"}
            </button>
            <span className="muted note">
              Sample data: documentation addresses and placeholder accounts.
            </span>
          </div>
        </section>

        <section className="section reveal" id="features">
          <div className="section-head">
            <h2>Every feature, where it lives</h2>
            <p className="intro muted">
              Pick a feature: the window on the right frames exactly where it
              appears in the app.
            </p>
          </div>
          <FeatureExplorer />
        </section>

        <section className="section reveal" id="run">
          <div className="section-head">
            <h2>Run it</h2>
            <p className="intro muted">
              Rust, Tauri, and the AWS credential cache you already have. No
              CLI wrapping, no agents.
            </p>
          </div>
          <div className="code">
            <pre>
              <span className="prompt">$ </span>
              {COMMAND.split("\n").join("\n$ ")}
            </pre>
            <button type="button" className={`copy${copied ? " copied" : ""}`} onClick={copyCommand}>
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </section>

        <section className="section support reveal" id="support">
          <p className="muted">
            SSM Manager is free and open source. If it saves you a terminal
            tab, you can support its development through PayPal.
          </p>
          <DonateButton theme={theme} />
        </section>
      </main>

      <footer>
        <div className="wrap foot">
          <img src="./logo.svg" alt="" width="20" height="20" />
          <span>SSM Manager</span>
          <span className="spacer" />
          <a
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
