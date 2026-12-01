import { useEffect, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";

import LogoScene from "./LogoScene";
import Showcase from "./Showcase";
import FeatureExplorer from "./FeatureExplorer";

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
          <span className="spacer" />
          <a
            className="ghost"
            href="https://github.com/andikurnia/rust-ssm-manager"
            target="_blank"
            rel="noopener"
          >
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
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M15 3h6v6" />
                  <path d="M10 14 21 3" />
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                </svg>
                View on GitHub
              </a>
              <a
                className="btn"
                href="https://paypal.me/andikurnia"
                target="_blank"
                rel="noopener"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z" />
                </svg>
                Donate
              </a>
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
          <a
            className="btn primary donate"
            href="https://paypal.me/andikurnia"
            target="_blank"
            rel="noopener"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z" />
            </svg>
            Donate via PayPal
          </a>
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
            andikurnia/rust-ssm-manager
          </a>
        </div>
      </footer>
    </>
  );
}
