import "@xterm/xterm/css/xterm.css";

import { Channel } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal as XTerm } from "@xterm/xterm";
import { useEffect, useRef } from "react";

import { ptyKill, ptyResize, ptyWrite, startSession } from "../api";

type Props = {
  profile: string;
  region: string;
  target: string;
  /** Called when the session ends by itself so the caller can close the pane. */
  onEnded: () => void;
};

export default function Terminal({ profile, region, target, onEnded }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);

  // Held in a ref so a re-render does not tear down and reopen the session.
  const endedRef = useRef(onEnded);
  endedRef.current = onEnded;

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

    startSession(profile, region, target, output)
      .then((id) => {
        if (disposed) {
          // Unmounted before the session was ready; do not leak it.
          void ptyKill(id).catch(() => {});
          return;
        }
        sessionId = id;
        void ptyResize(id, term.cols, term.rows).catch(() => {});
      })
      .catch((cause) => {
        if (!disposed) term.writeln(`\r\n\x1b[31m${String(cause)}\x1b[0m\r\n`);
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
  }, [profile, region, target]);

  return <div ref={hostRef} className="h-full w-full overflow-hidden" />;
}
