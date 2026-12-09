import "@xterm/xterm/css/xterm.css";

import { Channel } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal as XTerm } from "@xterm/xterm";
import { useEffect, useRef, useState } from "react";

import {
  CONNECTION_EVENT,
  probeAws,
  ptyKill,
  ptyResize,
  ptyWrite,
  runSignIn,
  startSession,
  type ConnectionChange,
  type Link,
} from "../api";
import { useT } from "../i18n";
import { Icon } from "./Chrome";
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

/** The link states worth showing a banner for. `ok` clears the banner, so it
 *  never appears in one — and that makes the copy lookup total. */
type LinkProblem = Exclude<Link, "ok">;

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

  /** The monitor's latest reading for this pane's session. Null means healthy:
   *  the backend only speaks when the link changes, so the pane opens on the
   *  same assumption it does. */
  const [link, setLink] = useState<{
    state: LinkProblem;
    detail?: string;
  } | null>(null);
  const [probing, setProbing] = useState(false);
  /** Set once this session's credential refusal has been reported, so a monitor
   *  that repeats it on every poll cannot re-open the notice. */
  const authNotified = useRef(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let sessionId: string | null = null;
    let resizeTimer: number | undefined;

    // A re-run opens a different session, so whatever the last one reported
    // no longer applies to this pane.
    setLink(null);
    setProbing(false);
    authNotified.current = false;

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

    const unlistenLink = listen<ConnectionChange>(
      CONNECTION_EVENT,
      (event) => {
        const change = event.payload;
        // Filter on the pty id exactly as the ended listener does: the
        // monitor watches every open session, this pane owns one.
        if (change.id !== sessionId) return;
        if (change.state === "auth" && change.detail && !authNotified.current) {
          authNotified.current = true;
          authErrorRef.current?.(change.detail);
        }
        setLink(
          change.state === "ok"
            ? null
            : { state: change.state, detail: change.detail },
        );
      },
    );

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
      void unlistenLink.then((unsub) => unsub());
      term.dispose();
      if (sessionId) void ptyKill(sessionId).catch(() => {});
    };
  }, [mode, profile, region, target]);

  /**
   * Probes now instead of waiting for the monitor's next poll, so a network
   * that came back can be confirmed without a click loop. The answer is
   * applied to the banner directly: the monitor only re-emits on a change,
   * so it may still be reporting the old link for up to a poll.
   */
  const retry = async () => {
    if (probing) return;
    setProbing(true);
    try {
      const result = await probeAws(profile, region);
      if (result.state === "auth") {
        if (result.detail && !authNotified.current) {
          authNotified.current = true;
          authErrorRef.current?.(result.detail);
        }
        setLink({ state: "auth", detail: result.detail });
        return;
      }
      setLink(
        result.state === "ok"
          ? null
          : { state: result.state, detail: result.detail },
      );
    } catch {
      // A probe that fails itself leaves the banner untouched; the monitor's
      // next poll owns reporting it.
    } finally {
      setProbing(false);
    }
  };

  const linkCopy: Record<LinkProblem, { title: string; body: string }> = {
    dead: { title: t("link.dead"), body: t("link.deadBody") },
    unreachable: {
      title: t("link.unreachable"),
      body: t("link.unreachableBody"),
    },
    auth: { title: t("link.auth"), body: t("link.authBody") },
  };

  return (
    <div className="relative flex h-full w-full flex-col">
      {link && (
        <div className="flex flex-wrap items-start gap-3 border-b border-base-300/60 bg-base-200 px-3 py-2">
          <Icon
            name="alertTriangle"
            className="mt-0.5 size-4 shrink-0 text-base-content/70"
          />
          {/* Live region only: the monitor repeats itself on every poll, and
              the action buttons must not be re-announced with it. */}
          <div aria-live="polite" className="min-w-0 flex-1 text-sm">
            <p className="font-medium">
              <FlipText>{linkCopy[link.state].title}</FlipText>
            </p>
            <p className="text-xs text-base-content/70">
              <FlipText>{linkCopy[link.state].body}</FlipText>
            </p>
            {link.detail && (
              <p
                className="mt-1 truncate font-mono text-xs text-base-content/60"
                title={link.detail}
              >
                {link.detail}
              </p>
            )}
          </div>
          {link.state === "unreachable" ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void retry()}
              disabled={probing}
            >
              <Icon name="refresh" className="size-3.5" />
              <FlipText>{probing ? t("link.probing") : t("action.retry")}</FlipText>
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onEnded()}
            >
              <FlipText>{t("link.closeSession")}</FlipText>
            </button>
          )}
        </div>
      )}
      <div ref={hostRef} className="min-h-0 w-full flex-1 overflow-hidden" />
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
