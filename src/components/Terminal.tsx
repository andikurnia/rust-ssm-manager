import "@xterm/xterm/css/xterm.css";

import { Channel } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal as XTerm } from "@xterm/xterm";
import { useEffect, useRef, useState } from "react";

import { ptyKill, ptyResize, ptyWrite, runSignIn, startSession } from "../api";
import { useT } from "../i18n";
import FlipText from "./FlipText";

type SessionProps = {
  mode: "session";
  profile: string;
  region: string;
  target: string;
  /** Called when the session ends by itself so the caller can react. */
  onEnded: () => void;
  /** Called when the launch failed, so auth failures can redirect the app. */
  onAuthError?: (message: string) => void;
};

type SignInProps = {
  mode: "signin";
  profile: string;
  /** Called when the command exits so the caller can re-check credentials. */
  onEnded: () => void;
  /** Called when the launch failed, so auth failures can redirect the app. */
  onAuthError?: (message: string) => void;
};

type Props = SessionProps | SignInProps;

export default function Terminal(props: Props) {
  const { mode, profile, onEnded } = props;
  const t = useT();
  // Unavailable in sign-in mode; kept as plain strings so the effect below has
  // stable, primitive dependencies either way.
  const region = props.mode === "session" ? props.region : "";
  const target = props.mode === "session" ? props.target : "";

  const hostRef = useRef<HTMLDivElement>(null);
  // StartSession is a network round trip; without this the pane is just blank.
  const [connecting, setConnecting] = useState(true);

  // Held in a ref so a re-render does not tear down and reopen the session.
  const endedRef = useRef(onEnded);
  endedRef.current = onEnded;

  // Same reasoning as endedRef: the effect must not restart when the caller
  // hands over a new callback identity.
  const authErrorRef = useRef(props.onAuthError);
  authErrorRef.current = props.onAuthError;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let sessionId: string | null = null;
    let resizeTimer: number | undefined;

    const term = new XTerm({
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
      fontSize: 13,
      cursorBlink: true,
      scrollback: 5000,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host);
    // The container can be zero-sized on first paint; fit() throws then.
    try {
      fit.fit();
    } catch {
      /* sized by the ResizeObserver below */
    }

    const dataSubscription = term.onData((data) => {
      if (sessionId) void ptyWrite(sessionId, data).catch(() => {});
    });

    const output = new Channel<ArrayBuffer>();
    output.onmessage = (bytes) => {
      if (!disposed) term.write(new Uint8Array(bytes));
    };

    const started =
      mode === "session"
        ? startSession(profile, region, target, output)
        : runSignIn(profile, output);

    started
      .then((id) => {
        if (disposed) {
          // Unmounted before the process was ready; do not leak it.
          void ptyKill(id).catch(() => {});
          return;
        }
        setConnecting(false);
        sessionId = id;
        void ptyResize(id, term.cols, term.rows).catch(() => {});
      })
      .catch((cause) => {
        if (disposed) return;
        // Clear the overlay so the error below is the only thing reported.
        setConnecting(false);
        term.writeln(`\r\n\x1b[31m${String(cause)}\x1b[0m\r\n`);
        authErrorRef.current?.(String(cause));
      });

    const unlisten = listen<string>("ssm-session-ended", (event) => {
      if (event.payload === sessionId) endedRef.current();
    });

    const observer = new ResizeObserver(() => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        try {
          fit.fit();
        } catch {
          return;
        }
        if (sessionId) void ptyResize(sessionId, term.cols, term.rows).catch(() => {});
      }, 50);
    });
    observer.observe(host);

    return () => {
      disposed = true;
      window.clearTimeout(resizeTimer);
      observer.disconnect();
      dataSubscription.dispose();
      void unlisten.then((unsub) => unsub());
      term.dispose();
      if (sessionId) void ptyKill(sessionId).catch(() => {});
    };
  }, [mode, profile, region, target]);

  return (
    <div className="relative h-full w-full">
      <div ref={hostRef} className="h-full w-full overflow-hidden" />
      {connecting && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-base-100/80 text-sm text-base-content/60">
          <span className="loading loading-spinner loading-md" />
          <span>
            <FlipText>
              {mode === "session"
                ? t("terminal.connecting", { target })
                : t("terminal.startingSignIn")}
            </FlipText>
          </span>
        </div>
      )}
    </div>
  );
}
