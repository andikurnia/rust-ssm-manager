import { useEffect, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";

import LogoScene from "./LogoScene";
import Showcase from "./Showcase";

const COMMAND = [
  "git clone https://github.com/andikurnia/rust-ssm-manager.git",
  "cd rust-ssm-manager",
  "pnpm install",
  "pnpm tauri dev",
].join("\n");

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

        <section className="section reveal">
          <div className="section-head">
            <h2>What it does</h2>
            <p className="intro muted">Every part of the session loop, in one place.</p>
          </div>
          <dl className="spec">
            <div>
              <dt>
                <span className="lamp" />
                Profile readiness
              </dt>
              <dd>
                Knows whether an SSO or <code>aws login</code> token is cached,
                expired, or still refreshable, and redirects you to sign-in the
                moment credentials stop working.
              </dd>
            </div>
            <div>
              <dt>Embedded terminals</dt>
              <dd>
                Sign-in commands and sessions run inside the window, so the
                output stays visible instead of guessed at. Prefer your own
                terminal? Connect hands the session out with the exact command
                shown first.
              </dd>
            </div>
            <div>
              <dt>Fleet search</dt>
              <dd>
                Search every SSM-managed instance by id, hostname, or IP;
                filter by clicking tags; see status, platform version, and last
                ping in one row.
              </dd>
            </div>
            <div>
              <dt>Distro-aware setup</dt>
              <dd>
                The login view reads your distribution and shows which tools
                are missing, offering the .deb or .rpm that actually fits your
                Linux.
              </dd>
            </div>
            <div>
              <dt>Two skins</dt>
              <dd>
                A dark graphite console and a light counterpart, remembered
                between launches.
              </dd>
            </div>
          </dl>
        </section>

        <section className="section reveal">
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
