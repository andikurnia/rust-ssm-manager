import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  checkProfile,
  connectCommand,
  effectiveRegion,
  getAwsEnv,
  isAuthError,
  listInstances,
  listProfiles,
  listRegions,
  logoutProfile,
  openConnectTerminal,
  probeAws,
  searchInstances,
  type AwsEnv,
  type InstanceTag,
  type ProbeResult,
  type Profile,
  type ProfileCheck,
  type SsmInstance,
} from "./api";
import {
  Icon,
  ProfileMenu,
  formatTimestamp,
  localizeNotes,
  useDisclosure,
  useOverlayExit,
} from "./components/Chrome";
import FlipText from "./components/FlipText";
import LanguageSwitch from "./components/LanguageSwitch";
import LoginPage from "./components/LoginPage";
import ThemeSwitch from "./components/ThemeSwitch";
import Terminal from "./components/Terminal";
import { writeClipboard } from "./clipboard";
import { MARK, useI18n, useT, withNodes } from "./i18n";
import { FALLBACK_REGIONS, regionLabel } from "./regions";
import { THEME_KEY, storedTheme, type ThemeName } from "./theme";

type ActiveSession = {
  target: string;
  label: string;
  /** Shown in the terminal header; the Name tag renders as "Instance Name". */
  tags: InstanceTag[];
};

/** The Display switch as a reveal: the new skin wipes out from the button
 *  that asked for it. Webviews without the View Transitions API — and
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

/** Instances fetched per Load more click; also the API's maximum page size. */
const PAGE_SIZE = 50;

/** The computer's own timezone, as the webview resolves it. */
const TIMEZONE =
  Intl.DateTimeFormat().resolvedOptions().timeZone ?? "local time";

/** setTimeout accepts at most a 32-bit delay; tokens can outlive it. */
const MAX_TIMEOUT_MS = 2_147_483_647;

/** Background reachability cadence: slow enough to be a rounding error
 *  against SSM's request quota, fast enough that a dropped network is
 *  noticed while the user is still at the keyboard. */
const PROBE_INTERVAL_MS = 60_000;

export default function App() {
  const { t, lang } = useI18n();
  const [env, setEnv] = useState<AwsEnv | null>(null);
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [check, setCheck] = useState<ProfileCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Set when a call failed because the credentials stopped working; the SDK's
   *  refusal outranks the cache and holds the gate closed until recovery. */
  const [authFailed, setAuthFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [regionChoice, setRegionChoice] = useState<string | null>(null);
  const [region, setRegion] = useState<string | null>(null);
  /** The account's own regions; null until sign-in answers, or when the
   *  policy refuses both discovery paths and the bundled list stands in. */
  const [accountRegions, setAccountRegions] = useState<string[] | null>(null);
  const [items, setItems] = useState<SsmInstance[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [instancesError, setInstancesError] = useState<string | null>(null);
  /** The background probe's answer when AWS could not be reached at all.
   *  Null while AWS answers, so the banner exists only during an outage. */
  const [reach, setReach] = useState<ProbeResult | null>(null);
  const [instancesBusy, setInstancesBusy] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [query, setQuery] = useState("");
  /** What was actually submitted; empty means browsing rather than searching. */
  const [activeQuery, setActiveQuery] = useState("");
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [signIn, setSignIn] = useState<string | null>(null);
  const [sessionClosing, dismissSession] = useOverlayExit();
  const [signInClosing, dismissSignIn] = useOverlayExit();
  /** Instance whose terminal launch is awaiting confirmation. */
  const [pendingConnect, setPendingConnect] = useState<{
    target: string;
    label: string;
    command: string;
  } | null>(null);
  const [connectBusy, setConnectBusy] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [connectClosing, dismissConnect] = useOverlayExit();
  /** Log out deletes cached tokens: the rail button only opens this. */
  const [pendingLogout, setPendingLogout] = useState(false);
  const [logoutClosing, dismissLogout] = useOverlayExit();
  const [logoutBusy, setLogoutBusy] = useState(false);
  /** A token-requiring call refused the credentials: the workspace holds
   *  behind this instruction; its button is what closes the gate. */
  const [credentialNotice, setCredentialNotice] = useState<string | null>(
    null,
  );
  const [noticeClosing, dismissNotice] = useOverlayExit();
  /** Bumped to make the readiness check run again without changing profile. */
  const [checkNonce, setCheckNonce] = useState(0);
  /** Which console skin is applied; mirrored to <html data-theme> below. */
  const [theme, setTheme] = useState<ThemeName>(storedTheme);
  /** The Display button that asked for the last switch; feeds the reveal. */
  const themeOrigin = useRef<HTMLElement | null>(null);
  /** The rail disclosure: instant open, fading close (see useDisclosure). */
  const details = useDisclosure();

  /** One handler for both Display pairs (rail and login page): record which
   *  button asked so the theme effect can anchor the reveal there. */
  const chooseTheme = useCallback((next: ThemeName, origin: HTMLElement) => {
    themeOrigin.current = origin;
    setTheme(next);
  }, []);

  const profile = profiles?.find((p) => p.name === selected) ?? null;

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    setAuthFailed(null);
    setCredentialNotice(null);
    try {
      const [nextEnv, nextProfiles] = await Promise.all([
        getAwsEnv(),
        listProfiles(),
      ]);
      setEnv(nextEnv);
      setProfiles(nextProfiles);
      setSelected((prev) =>
        prev && nextProfiles.some((p) => p.name === prev)
          ? prev
          : (nextProfiles[0]?.name ?? null),
      );
      // Refresh has to re-run the readiness check too: `selected` is preserved
      // above, so without this a sign-in done in the terminal would never be
      // noticed and the profile would stay "not ready" forever.
      setCheckNonce((nonce) => nonce + 1);
      // …and re-fetch whatever the previous failure cleared, so a successful
      // Refresh lands on a populated list rather than the old error.
      setReloadNonce((nonce) => nonce + 1);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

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
      /* no storage, session keeps the choice */
    }
  }, [theme]);

  /** Re-runs the readiness check for the current profile. */
  const recheck = useCallback(
    () => setCheckNonce((nonce) => nonce + 1),
    [],
  );

  /**
   * Routes a failed call that means "the credentials stopped working" to the
   * re-login instruction. The SDK's refusal outranks the cache: `check()` can
   * only see that a refresh token exists, not that AWS will still accept it,
   * so a profile can claim `ready` while every call fails — only the failed
   * call proves the session is gone. Over the workspace the popup holds the
   * instruction and its button sets `authFailed`; on the login page the
   * alert already reports it, so the refusal lands there directly.
   */
  const noteAuthFailure = useCallback(
    (cause: unknown) => {
      const message = String(cause);
      if (!isAuthError(message)) return;
      if (profile && check && check.ready && !authFailed) {
        setCredentialNotice(message);
      } else {
        setAuthFailed(message);
      }
      recheck();
    },
    [recheck, profile, check, authFailed],
  );

  // Held in a ref so the background probe's effect does not restart every
  // time this callback's own dependencies change — each readiness re-check
  // would otherwise reset the poll timer from zero.
  const authFailureRef = useRef(noteAuthFailure);
  authFailureRef.current = noteAuthFailure;

  /** The refusal popup's only action: close it, then hand the gate the
   *  message so the login page reports what happened. */
  const goToLogin = () => {
    dismissNotice(() => {
      setCredentialNotice(null);
      setAuthFailed(credentialNotice);
    });
  };

  /** Closing the sign-in pane: a sign-in attempt has to forget the failure
   *  that sent the user here, or a successful one could never open the gate. */
  const finishSignIn = useCallback(() => {
    setAuthFailed(null);
    setCredentialNotice(null);
    setReloadNonce((nonce) => nonce + 1);
    recheck();
  }, [recheck]);

  // Switching profile drops any region picked for the previous one, along with
  // the search text and any open session or sign-in.
  useEffect(() => {
    setRegionChoice(null);
    setSession(null);
    setSignIn(null);
    setPendingConnect(null);
    setConnectError(null);
    setAuthFailed(null);
    setCredentialNotice(null);
    setQuery("");
    setActiveQuery("");
  }, [selected]);

  useEffect(() => {
    if (!selected) {
      setRegion(null);
      return;
    }

    let cancelled = false;
    effectiveRegion(selected, regionChoice)
      .then((resolved) => {
        if (!cancelled) setRegion(resolved);
      })
      .catch(() => {
        if (!cancelled) setRegion(regionChoice ?? "");
      });

    return () => {
      cancelled = true;
    };
  }, [selected, regionChoice]);

  // The picker starts on the bundled list and swaps to the account's regions
  // once the profile is known to work. Discovery needs working credentials, so
  // it runs on readiness rather than on selection; a refusal (a policy that
  // omits ec2:DescribeRegions and ssm:GetParametersByPath) leaves the bundled
  // list in place, because a convenience list must never break the picker.
  useEffect(() => {
    if (!selected || !check?.ready) {
      setAccountRegions(null);
      return;
    }

    let cancelled = false;
    listRegions(selected)
      .then((found) => {
        if (!cancelled) setAccountRegions(found.length > 0 ? found : null);
      })
      .catch((cause) => {
        if (!cancelled) {
          setAccountRegions(null);
          // A refusal usually means a missing policy, and the bundled list
          // stands; a credential error is the session dying and must surface
          // like every other token request.
          noteAuthFailure(cause);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selected, check?.ready]);

  // One effect owns instance data: it either opens the first window of the
  // browse list or runs a complete server-side search.
  useEffect(() => {
    // Nothing is listable until the profile is known to work — fetching with
    // credentials that cannot authenticate would only produce an error.
    if (!selected || !region || !check?.ready) {
      setItems(null);
      setCursor(null);
      setHasMore(false);
      // The gate closed while a fetch was in flight; its stop() is cancelled,
      // so this branch owns the spinner from here.
      setInstancesBusy(false);
      return;
    }

    let cancelled = false;
    setInstancesBusy(true);
    setInstancesError(null);
    // Drop whatever is on screen so the loader always owns the list. Without
    // this, a profile switch would keep showing the previous account's rows.
    setItems(null);
    setCursor(null);
    setHasMore(false);

    const fail = (cause: unknown) => {
      if (cancelled) return;
      setItems(null);
      setCursor(null);
      setHasMore(false);
      setInstancesError(String(cause));
      // The credentials died mid-session: hold the gate closed so the app
      // lands on the login page instead of leaving a dead list on screen.
      noteAuthFailure(cause);
    };
    const stop = () => {
      if (!cancelled) setInstancesBusy(false);
    };

    if (activeQuery) {
      searchInstances(selected, region, activeQuery)
        .then((found) => {
          if (cancelled) return;
          setItems(found);
          setCursor(null);
          setHasMore(false);
        })
        .catch(fail)
        .finally(stop);
    } else {
      listInstances(selected, region, null, PAGE_SIZE)
        .then((page) => {
          if (cancelled) return;
          setItems(page.items);
          setCursor(page.next_cursor);
          setHasMore(Boolean(page.next_cursor));
        })
        .catch(fail)
        .finally(stop);
    }

    return () => {
      cancelled = true;
    };
  }, [selected, region, check?.ready, activeQuery, reloadNonce]);

  // Clear the previous profile's result only when the profile itself changes.
  // A re-check has to leave the current result on screen: clearing it here
  // would unmount whatever depends on `check`, and a sign-in started from the
  // login page would lose its own state every time it polled.
  useEffect(() => {
    setCheck(null);
  }, [selected]);

  useEffect(() => {
    if (!selected) return;

    let cancelled = false;
    // The language rides along: switching it re-runs the check so the
    // headline and notes come back in the new language.
    checkProfile(selected, lang)
      .then((result) => {
        if (!cancelled) setCheck(result);
      })
      .catch((cause) => {
        if (!cancelled) setError(String(cause));
      });

    return () => {
      cancelled = true;
    };
  }, [selected, checkNonce, lang]);

  // Watch the token's own expiry: when it passes, re-check so a session that
  // dies quietly in the background still redirects to the login page. A delay
  // of zero or less is deliberately not scheduled — a refreshable `aws login`
  // token can be past expiry while the profile stays ready, and re-checking
  // on a timer that never advances would spin forever.
  useEffect(() => {
    if (!check?.ready || !check.token_expires_at) return;

    const expiresAt = Date.parse(check.token_expires_at);
    if (Number.isNaN(expiresAt)) return;

    const delay = expiresAt - Date.now();
    if (delay <= 0) return;

    const timer = window.setTimeout(
      recheck,
      Math.min(delay, MAX_TIMEOUT_MS),
    );
    return () => window.clearTimeout(timer);
  }, [check, recheck]);

  // Background reachability: one cheap call on a slow cadence, plus one
  // whenever the window returns to the foreground, so a laptop that slept or
  // lost its network is noticed without a click. Only a transport failure
  // earns the banner — a refusal AWS *answered* still proves the network is
  // fine, and a credential refusal already routes through noteAuthFailure.
  useEffect(() => {
    if (!selected || !region || !check?.ready) {
      setReach(null);
      return;
    }

    let cancelled = false;
    let running = false;
    let timer: number | undefined;

    const schedule = () => {
      if (!cancelled) timer = window.setTimeout(() => void run(), PROBE_INTERVAL_MS);
    };

    const run = async () => {
      // A foreground wake-up can land while a poll is still in flight;
      // skipping it keeps one timer chain rather than two racing.
      if (cancelled || running) return;
      running = true;

      let outcome: ProbeResult | null = null;
      try {
        outcome = await probeAws(selected, region);
      } catch (cause) {
        if (!cancelled) authFailureRef.current(cause);
      }
      running = false;

      if (cancelled || !outcome) {
        schedule();
        return;
      }
      if (outcome.state === "auth") {
        // The credential notice owns the screen from here; probing further
        // would only repeat a refusal the user must act on first.
        setReach(null);
        authFailureRef.current(outcome.detail ?? "");
        return;
      }
      setReach(outcome.state === "ok" ? null : outcome);
      schedule();
    };

    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      // The pending tick would fire on top of this one; drop it and probe
      // now, since coming back to the window is exactly the moment worth
      // checking.
      window.clearTimeout(timer);
      void run();
    };

    void run();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [selected, region, check?.ready]);

  // A sign-in that made the profile ready closes its own terminal pane, which
  // is the return half of the redirect: login page → sign-in → main app. A
  // pending auth failure keeps it open — the check can still claim `ready`
  // from a stale cache while the gate is deliberately closed.
  useEffect(() => {
    if (signIn && check?.ready && !authFailed)
      dismissSignIn(() => setSignIn(null));
  }, [signIn, check?.ready, authFailed]);

  /** Resolves the command first, so the dialog shows exactly what will run. */
  const askConnect = async (target: string, label: string) => {
    if (!selected || !region) return;

    setConnectError(null);
    try {
      const command = await connectCommand(selected, region, target);
      setPendingConnect({ target, label, command });
    } catch (cause) {
      setError(String(cause));
      noteAuthFailure(cause);
    }
  };

  const confirmConnect = async () => {
    if (!pendingConnect || !selected || !region) return;

    setConnectBusy(true);
    setConnectError(null);
    try {
      await openConnectTerminal(selected, region, pendingConnect.target);
      dismissConnect(() => setPendingConnect(null));
    } catch (cause) {
      setConnectError(String(cause));
      noteAuthFailure(cause);
    } finally {
      setConnectBusy(false);
    }
  };

  /**
   * Ends the profile's cached session: the tokens are deleted, the re-check
   * finds nothing to authenticate with, and the gate lands the app on the
   * login page.
   */
  const logout = async () => {
    if (!selected) return;

    setLogoutBusy(true);
    try {
      await logoutProfile(selected);
      setAuthFailed(null);
      recheck();
    } catch (cause) {
      setError(String(cause));
    } finally {
      setLogoutBusy(false);
    }
  };

  const regionOptions = useMemo(() => {
    const options = new Set(accountRegions ?? FALLBACK_REGIONS);
    if (profile?.region) options.add(profile.region);
    // `region` lags `regionChoice` by one resolution round-trip; adding both
    // keeps the controlled select from flashing an empty value.
    if (regionChoice) options.add(regionChoice);
    if (region) options.add(region);
    return [...options].sort();
  }, [accountRegions, profile?.region, regionChoice, region]);

  const canConnect = Boolean(check?.ready) && Boolean(region);

  /** Kinds that keep a token in a cache this app is able to delete. */
  const canLogout = Boolean(
    profile &&
      (profile.kind === "login" ||
        profile.kind === "sso" ||
        profile.kind === "sso-session"),
  );

  /** Appends the next window, skipping ids already shown — registrations can
   *  change mid-pagination and repeat a node across pages. */
  const loadMore = useCallback(async () => {
    if (!selected || !region || !cursor || loadingMore) return;

    setLoadingMore(true);
    try {
      const page = await listInstances(selected, region, cursor, PAGE_SIZE);
      setItems((prev) => mergeById(prev ?? [], page.items));
      setCursor(page.next_cursor);
      setHasMore(Boolean(page.next_cursor));
    } catch (cause) {
      setInstancesError(String(cause));
      noteAuthFailure(cause);
    } finally {
      setLoadingMore(false);
    }
  }, [selected, region, cursor, loadingMore, recheck, noteAuthFailure]);

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    setActiveQuery(query.trim());
    setReloadNonce((nonce) => nonce + 1);
  };

  const clearSearch = () => {
    setQuery("");
    setActiveQuery("");
    setReloadNonce((nonce) => nonce + 1);
  };

  /** The reachability banner's Retry: probe now instead of waiting for the
   *  background loop's next tick. */
  const retryReach = async () => {
    if (!selected || !region) return;
    try {
      const result = await probeAws(selected, region);
      if (result.state === "auth") {
        setReach(null);
        noteAuthFailure(result.detail ?? "");
        return;
      }
      setReach(result.state === "ok" ? null : result);
    } catch (cause) {
      noteAuthFailure(cause);
    }
  };

  /** Clicking a tag runs it as a search: `key=value` narrows to that tag, and
   *  trimming it down to just the value still matches. */
  const filterByTag = (tag: string) => {
    setQuery(tag);
    setActiveQuery(tag);
    setReloadNonce((nonce) => nonce + 1);
  };

  return (
    <div className="min-h-screen bg-base-100 text-base-content">
      {profile && check && check.ready && !authFailed ? (
        <div className="app-shell">
          <aside className="app-rail">
            <div className="rail-brand flex items-center gap-2.5">
              <img
                src="/logo.svg"
                alt=""
                className="size-9 shrink-0"
                width={36}
                height={36}
              />
              <div className="min-w-0">
                <h1 className="text-sm font-semibold leading-tight">
                  SSM Manager
                </h1>
                <p className="text-xs leading-tight text-base-content/80">
                  <FlipText>{t("brand.tagline")}</FlipText>
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="micro">
                <FlipText>{t("rail.profile")}</FlipText>
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <ProfileMenu
                  profiles={profiles}
                  selected={selected}
                  onSelect={setSelected}
                />
                <span className="badge badge-ghost badge-xs">
                  <FlipText>
                    {t("rail.profileCount", { n: profiles?.length ?? 0 })}
                  </FlipText>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-xs font-medium">
                  {profile.name}
                </span>
                <span className="badge badge-outline badge-xs">
                  <FlipText>{t(`kind.${profile.kind}`)}</FlipText>
                </span>
              </div>
              {profile.account_id && (
                <span className="font-mono text-xs text-base-content/75">
                  {profile.account_id}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="micro">
                <FlipText>{t("rail.session")}</FlipText>
              </span>
              <span className="flex items-start gap-2 text-xs text-base-content/80">
                <span
                  className={`mt-1 inline-block size-2 shrink-0 rounded-full ${
                    check.ready ? "bg-success" : "bg-warning"
                  }`}
                  aria-hidden="true"
                />
                <span>
                  <FlipText>{check.headline}</FlipText>
                </span>
              </span>
              {check.token_expires_at && (
                <span className="text-xs text-base-content/75">
                  <FlipText>
                    {t("rail.validUntil", {
                      ts: formatTimestamp(check.token_expires_at, lang),
                    })}
                  </FlipText>
                </span>
              )}
            </div>

            <details
              open={details.open}
              className={`rail-details collapse collapse-arrow${
                details.closing ? " is-closing" : ""
              }`}
            >
              <summary
                className="collapse-title min-h-0 py-1.5 text-xs font-medium"
                onClick={(event) => {
                  event.preventDefault();
                  details.toggle();
                }}
              >
                <FlipText>{t("rail.details")}</FlipText>
              </summary>
              <div className="collapse-content px-3 pb-2">
                {check.notes.length > 0 && (
                  <ul className="mb-2 ml-4 list-disc space-y-0.5 text-xs">
                    {check.notes.map((note) => (
                      <li key={note}>
                        <FlipText>{localizeNotes(note, lang)}</FlipText>
                      </li>
                    ))}
                  </ul>
                )}

                <dl className="grid grid-cols-1 gap-2.5">
                  <Field label={t("field.region")} value={profile.region} mono />
                  <Field
                    label={t("field.account")}
                    value={profile.account_id}
                    mono
                  />
                  <Field
                    label={t("field.ssoRole")}
                    value={profile.sso_role_name}
                    mono
                  />
                  <Field
                    label={t("field.ssoSession")}
                    value={profile.sso_session}
                    mono
                  />
                  <Field
                    label={t("field.ssoRegion")}
                    value={profile.sso_region}
                    mono
                  />
                  <Field
                    label={t("field.loginSession")}
                    value={profile.login_session}
                    mono
                  />
                  <Field
                    label={t("field.startUrl")}
                    value={profile.sso_start_url}
                    mono
                  />
                  <Field
                    label={t("field.roleArn")}
                    value={profile.role_arn}
                    mono
                  />
                  <Field
                    label={t("field.sourceProfile")}
                    value={profile.source_profile}
                    mono
                  />
                </dl>

                <div className="divider my-1 text-xs">
                  <FlipText>{t("rail.definedIn")}</FlipText>
                </div>
                <ul className="space-y-0.5 text-xs text-base-content/70">
                  <li>
                    {profile.in_config ? "✓" : "—"} config{" "}
                    <span className="font-mono">{env?.config_path}</span>
                  </li>
                  <li>
                    {profile.in_credentials ? "✓" : "—"} credentials{" "}
                    <span className="font-mono">{env?.credentials_path}</span>
                  </li>
                </ul>
              </div>
            </details>

            <div className="rail-actions flex flex-col gap-2">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void load()}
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
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setPendingLogout(true)}
                disabled={logoutBusy || !canLogout}
                title={
                  canLogout
                    ? t("action.logoutTitleOn")
                    : t("action.logoutTitleOff")
                }
              >
                {logoutBusy ? (
                  <span className="loading loading-spinner loading-xs" />
                ) : (
                  <>
                    <Icon name="logout" className="size-3.5" />
                    <FlipText>{t("action.logout")}</FlipText>
                  </>
                )}
              </button>
            </div>

            {/* Preferences sit last in the rail, below the session actions:
                one compact row each, so both stay reachable in a narrow rail. */}
            <div className="flex flex-col gap-2">
              <ThemeSwitch theme={theme} onTheme={chooseTheme} />
              <LanguageSwitch />
            </div>
          </aside>

          <div className="app-workspace">
            <div className="command-bar">
              <div className="flex min-w-0 items-baseline gap-2">
                <h2 className="truncate text-base font-semibold">
                  <FlipText>{t("bar.title")}</FlipText>
                </h2>
                {items && items.length > 0 && (
                  <span className="text-xs text-base-content/60">
                    <FlipText>
                      {activeQuery
                        ? t(
                            items.length === 1
                              ? "list.matchOne"
                              : "list.matchMany",
                            { n: items.length },
                          )
                        : hasMore
                          ? t("list.loadedMore", { n: items.length })
                          : `${items.length}`}
                    </FlipText>
                  </span>
                )}
              </div>

              {/* One row: the field owns Search and Reset so region and
                  refresh keep their space, and the whole row is the form so
                  Enter in the field submits. It wraps as a unit rather than
                  squashing when the window gets narrow. */}
              <form
                className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2"
                onSubmit={submitSearch}
              >
                <div className="input input-sm input-bordered flex min-w-72 max-w-full flex-1 items-center gap-1.5 pr-1">
                  <Icon
                    name="search"
                    className="size-3.5 shrink-0 opacity-60"
                  />
                  <input
                    type="search"
                    className="min-w-0 grow bg-transparent outline-none"
                    placeholder={t("search.placeholder")}
                    aria-label={t("search.label")}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                  <button
                    type="submit"
                    className="btn btn-xs shrink-0"
                    disabled={instancesBusy}
                    title={t("search.submitTitle")}
                  >
                    {instancesBusy ? (
                      <span className="loading loading-spinner loading-xs" />
                    ) : (
                      <>
                        <Icon name="search" className="size-3" />
                        <FlipText>{t("search.submit")}</FlipText>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs shrink-0"
                    onClick={clearSearch}
                    title={t("search.resetTitle")}
                  >
                    <Icon name="close" className="size-3" />
                    <FlipText>{t("search.reset")}</FlipText>
                  </button>
                </div>

                <select
                  className="select select-bordered select-sm w-72 shrink-0"
                  aria-label={t("region.label")}
                  value={regionChoice || region || ""}
                  onChange={(event) =>
                    setRegionChoice(event.target.value || null)
                  }
                >
                  <option value="">{t("region.auto")}</option>
                  {regionOptions.map((option) => (
                    <option key={option} value={option}>
                      {regionLabel(option, t)}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  className="btn btn-sm shrink-0"
                  onClick={() => setReloadNonce((nonce) => nonce + 1)}
                  disabled={instancesBusy}
                  title={t("bar.refreshTitle")}
                >
                  {instancesBusy ? (
                    <span className="loading loading-spinner loading-xs" />
                  ) : (
                    <>
                      <Icon name="refresh" className="size-3.5" />
                      <FlipText>{t("action.refresh")}</FlipText>
                    </>
                  )}
                </button>
              </form>
            </div>

            {/* No top padding: the sticky column header must pin flush under
                the command bar, with the listing visible right up to it. */}
            <main className="flex-1 px-4 pb-4">
              <section className="min-w-0 space-y-4">
                {error && (
                  <div
                    role="alert"
                    className="alert alert-error alert-soft text-sm"
                  >
                    <span>{error}</span>
                  </div>
                )}

              {region && (
                <>

                    {reach && (
                      <div className="alert alert-warning alert-soft flex flex-wrap items-center gap-3 text-sm">
                        <Icon
                          name="alertTriangle"
                          className="size-4 shrink-0"
                        />
                        {/* Live region only: the probe repeats itself on every
                            tick, and the Retry button must not be
                            re-announced with it. */}
                        <div aria-live="polite" className="min-w-0 flex-1">
                          <p className="font-medium">
                            <FlipText>{t("reach.unreachable")}</FlipText>
                          </p>
                          <p className="text-xs text-base-content/70">
                            <FlipText>{t("reach.unreachableBody")}</FlipText>
                          </p>
                          {reach.detail && (
                            <p
                              className="mt-1 truncate font-mono text-xs text-base-content/60"
                              title={reach.detail}
                            >
                              {reach.detail}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm shrink-0"
                          onClick={() => void retryReach()}
                        >
                          <Icon name="refresh" className="size-3.5" />
                          <FlipText>{t("action.retry")}</FlipText>
                        </button>
                      </div>
                    )}

                    {instancesError && (
                      <div
                        role="alert"
                        className="alert alert-error alert-soft text-sm"
                      >
                        <span>{instancesError}</span>
                      </div>
                    )}

                    {instancesBusy && (
                      <div className="flex flex-col items-center justify-center gap-2 py-8 text-sm text-base-content/60">
                        <span className="loading loading-spinner loading-md" />
                        <span>
                          <FlipText>
                            {activeQuery
                              ? t("list.searching", { q: activeQuery })
                              : t("list.listingIn", { region })}
                          </FlipText>
                        </span>
                      </div>
                    )}

                    {!instancesBusy && !activeQuery && items?.length === 0 && (
                      <p className="text-sm text-base-content/60">
                        <FlipText>{t("list.emptyRegion", { region })}</FlipText>
                      </p>
                    )}

                    {!instancesBusy && activeQuery && items?.length === 0 && (
                      <p className="text-sm text-base-content/60">
                        <FlipText>
                          {t("list.emptyMatch", { q: activeQuery })}
                        </FlipText>
                      </p>
                    )}

                    {items && items.length > 0 && (
                      <div className="first:pt-4 overflow-x-auto">
                        <table className="table table-sm">
                          <thead>
                            <tr className="text-xs uppercase tracking-wide text-base-content/50">
                              <th
                                className="font-medium"
                                title={t("table.nameTitle")}
                              >
                                <FlipText>{t("table.name")}</FlipText>
                              </th>
                              <th className="font-medium">
                                <FlipText>{t("table.instance")}</FlipText>
                              </th>
                              <th className="font-medium">
                                <FlipText>{t("table.ip")}</FlipText>
                              </th>
                              <th className="sticky right-0 z-30 bg-base-200" />
                            </tr>
                          </thead>
                          {items.map((instance) => (
                            <tbody
                              key={instance.instance_id}
                              className="row-pair"
                            >
                              <tr>
                                <td rowSpan={2} className="align-middle">
                                  <div className="flex max-w-[10rem] flex-col gap-1">
                                    <span className="truncate text-sm font-semibold">
                                      {nameOf(instance) ?? (
                                        <span className="font-normal text-base-content/55">
                                          —
                                        </span>
                                      )}
                                    </span>
                                    <StatusBadge
                                      status={instance.ping_status}
                                      lastPing={instance.last_ping}
                                    />
                                  </div>
                                </td>
                                <td className="text-xs">
                                  <span className="font-mono">
                                    {instance.instance_id}
                                  </span>
                                  {instance.computer_name && (
                                    <span className="ml-2 text-base-content/60">
                                      ({instance.computer_name})
                                    </span>
                                  )}
                                  <span className="ml-2 text-base-content/60">
                                    · {platformLabel(instance)}
                                  </span>
                                </td>
                                <td rowSpan={2} className="align-middle">
                                  <div className="grid grid-cols-[auto_1fr] items-center gap-x-1.5 gap-y-1">
                                    <span
                                      className="flex text-base-content/50"
                                      title={t("ip.private")}
                                    >
                                      <Icon name="lock" className="size-3" />
                                      <span className="sr-only">
                                        <FlipText>{t("ip.private")}</FlipText>
                                      </span>
                                    </span>
                                    <div className="flex items-center gap-1">
                                      <span className="font-mono text-xs">
                                        {instance.ip_address ?? "—"}
                                      </span>
                                      {instance.ip_address && (
                                        <CopyAddress
                                          value={instance.ip_address}
                                          label={t("row.copyPrivateIp")}
                                        />
                                      )}
                                    </div>
                                    <span
                                      className="flex text-base-content/50"
                                      title={t("ip.public")}
                                    >
                                      <Icon name="globe" className="size-3" />
                                      <span className="sr-only">
                                        <FlipText>{t("ip.public")}</FlipText>
                                      </span>
                                    </span>
                                    <div className="flex items-center gap-1">
                                      <span className="font-mono text-xs">
                                        {instance.public_ip ?? "—"}
                                      </span>
                                      {instance.public_ip && (
                                        <CopyAddress
                                          value={instance.public_ip}
                                          label={t("row.copyPublicIp")}
                                        />
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td
                                  rowSpan={2}
                                  className="sticky right-0 z-10 min-w-32 bg-inherit align-middle"
                                >
                                  {/* Stacked so both actions inherit the
                                      widest label's width: side by side they
                                      diverge ("Connect" vs "Terminal") and the
                                      pair reads ragged. */}
                                  <div className="flex flex-col gap-1">
                                    <button
                                      type="button"
                                      className="btn btn-xs btn-primary w-full whitespace-nowrap"
                                      disabled={!canConnect}
                                      title={
                                        canConnect
                                          ? t("row.connectTitle")
                                          : (check?.headline ??
                                            t("row.notReady"))
                                      }
                                      onClick={() =>
                                        setSession({
                                          target: instance.instance_id,
                                          label:
                                            instance.computer_name ??
                                            instance.instance_id,
                                          tags: instance.tags,
                                        })
                                      }
                                    >
                                      <Icon name="terminal" className="size-3" />
                                      <FlipText>{t("row.connect")}</FlipText>
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-outline btn-xs w-full whitespace-nowrap"
                                      disabled={!canConnect}
                                      title={
                                        canConnect
                                          ? t("row.terminalTitle")
                                          : (check?.headline ??
                                            t("row.notReady"))
                                      }
                                      onClick={() =>
                                        void askConnect(
                                          instance.instance_id,
                                          instance.computer_name ??
                                            instance.instance_id,
                                        )
                                      }
                                    >
                                      <Icon
                                        name="externalLink"
                                        className="size-3"
                                      />
                                      <FlipText>{t("row.terminal")}</FlipText>
                                    </button>
                                  </div>
                                </td>
                              </tr>
                              <tr>
                                <td className="align-middle">
                                  <TagList
                                    tags={instance.tags.filter(
                                      (tag) => !isNameTag(tag),
                                    )}
                                    onTagClick={filterByTag}
                                  />
                                </td>
                              </tr>
                            </tbody>
                          ))}
                        </table>
                      </div>
                    )}

                    {hasMore && (
                      <div className="flex justify-center">
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => void loadMore()}
                          disabled={loadingMore}
                        >
                          {loadingMore ? (
                            <span className="loading loading-spinner loading-xs" />
                          ) : (
                            <>
                              <Icon name="chevronDown" className="size-3.5" />
                              <FlipText>
                                {t("list.loadMore", { n: PAGE_SIZE })}
                              </FlipText>
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    {items && items.length > 0 && (
                      <p className="text-xs text-base-content/80">
                        <FlipText>{t("list.footnote")}</FlipText>{" "}
                        <FlipText>
                          {withNodes(t("list.footnoteTz", { tz: MARK }), [
                            <span key="tz" className="font-mono">
                              {TIMEZONE}
                            </span>,
                          ])}
                        </FlipText>
                      </p>
                    )}
                </>
              )}
            </section>
            </main>
          </div>

          {/* Confirmation before anything leaves the app: this hands the
              command to another application, so the user sees exactly what
              will run. */}
          {pendingConnect && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <div
                className={
                  "dialog-backdrop absolute inset-0 bg-black/50" +
                  (connectClosing ? " is-closing" : "")
                }
                aria-hidden="true"
                onClick={() => {
                  if (!connectBusy)
                    dismissConnect(() => setPendingConnect(null));
                }}
              />
              <div
                role="dialog"
                aria-modal="true"
                aria-label={t("dialog.connectAria")}
                className={
                  "relative w-full max-w-md rounded-box border border-base-300/60 bg-base-100 p-5 shadow-xl" +
                  (connectClosing ? " is-closing" : "")
                }
              >
                <h3 className="text-base font-semibold">
                  <FlipText>{t("dialog.connectTitle")}</FlipText>
                </h3>
                <p className="mt-2 text-sm text-base-content/70">
                  <FlipText>{t("dialog.connectLead")}</FlipText>
                </p>
                <pre className="mt-2 overflow-x-auto rounded-box bg-base-200 p-3 text-left font-mono text-sm">
                  {pendingConnect.command}
                </pre>
                <p className="mt-2 text-xs text-base-content/60">
                  <FlipText>{t("dialog.connectOutside")}</FlipText>
                </p>

                {connectError && (
                  <div
                    role="alert"
                    className="alert alert-error alert-soft mt-3 text-sm"
                  >
                    <span>{connectError}</span>
                  </div>
                )}

                <div className="mt-4 flex justify-end gap-2">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      dismissConnect(() => setPendingConnect(null))
                    }
                    disabled={connectBusy || connectClosing}
                  >
                    <FlipText>{t("action.cancel")}</FlipText>
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void confirmConnect()}
                    disabled={connectBusy || connectClosing}
                  >
                    {connectBusy ? (
                      <span className="loading loading-spinner loading-xs" />
                    ) : (
                      <Icon name="externalLink" className="size-4" />
                    )}
                    <FlipText>{t("dialog.openTerminal")}</FlipText>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Log out deletes the profile's cached tokens: confirm before
              the cache is touched. */}
          {pendingLogout && selected && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <div
                className={
                  "dialog-backdrop absolute inset-0 bg-black/50" +
                  (logoutClosing ? " is-closing" : "")
                }
                aria-hidden="true"
                onClick={() => {
                  if (!logoutBusy)
                    dismissLogout(() => setPendingLogout(false));
                }}
              />
              <div
                role="dialog"
                aria-modal="true"
                aria-label={t("dialog.logoutAria")}
                className={
                  "relative w-full max-w-md rounded-box border border-base-300/60 bg-base-100 p-5 shadow-xl" +
                  (logoutClosing ? " is-closing" : "")
                }
              >
                <h3 className="text-base font-semibold">
                  <FlipText>
                    {t("dialog.logoutTitle", { name: selected })}
                  </FlipText>
                </h3>
                <p className="mt-2 text-sm text-base-content/70">
                  <FlipText>{t("dialog.logoutLead")}</FlipText>
                </p>
                <div className="mt-4 flex justify-end gap-2">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => dismissLogout(() => setPendingLogout(false))}
                    disabled={logoutBusy || logoutClosing}
                  >
                    <FlipText>{t("action.cancel")}</FlipText>
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      dismissLogout(() => setPendingLogout(false));
                      void logout();
                    }}
                    disabled={logoutBusy || logoutClosing}
                  >
                    <Icon name="logout" className="size-4" />
                    <FlipText>{t("action.logout")}</FlipText>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* A token-requiring call refused the credentials: the workspace
              stays up behind the instruction, and the button is what closes
              the gate. */}
          {credentialNotice && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <div
                className={
                  "dialog-backdrop absolute inset-0 bg-black/50" +
                  (noticeClosing ? " is-closing" : "")
                }
                aria-hidden="true"
              />
              <div
                role="dialog"
                aria-modal="true"
                aria-label={t("dialog.credTitle")}
                className={
                  "relative w-full max-w-md rounded-box border border-base-300/60 bg-base-100 p-5 shadow-xl" +
                  (noticeClosing ? " is-closing" : "")
                }
              >
                <h3 className="text-base font-semibold">
                  <FlipText>{t("dialog.credTitle")}</FlipText>
                </h3>
                <p className="mt-2 text-sm text-base-content/70">
                  <FlipText>{t("dialog.credLead")}</FlipText>
                </p>
                <div className="mt-4 flex justify-end">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={goToLogin}
                    disabled={noticeClosing}
                  >
                    <Icon name="logout" className="size-4" />
                    <FlipText>{t("dialog.credAction")}</FlipText>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <LoginPage
          profiles={profiles}
          selected={selected}
          onSelect={setSelected}
          profile={profile}
          check={check}
          env={env}
          error={error}
          authError={authFailed}
          busy={busy}
          onRefresh={() => void load()}
          onSignIn={() => profile && setSignIn(profile.name)}
          refreshNonce={checkNonce}
          theme={theme}
          onTheme={chooseTheme}
        />
      )}

      {/* An established SSM session outlives its credentials, so this pane
          stays above the login page; closing it lands on the login page if
          the session expired meanwhile. */}
      {session && selected && region && (
        <div
          className={
            "pane-overlay fixed inset-0 z-50 flex flex-col bg-base-100" +
            (sessionClosing ? " is-closing" : "")
          }
        >
          <div className="navbar border-b border-base-300/60 bg-base-200 px-4">
            <div className="flex-1">
              <h2 className="text-sm font-semibold">{session.label}</h2>
              <p className="font-mono text-xs text-base-content/60">
                {selected} · {region} · {session.target}
              </p>
              {session.tags.length > 0 && (
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  <span className="mr-1 text-xs text-base-content/60">
                    <FlipText>{t("tags.label")}</FlipText>
                  </span>
                  {session.tags.map((tag) =>
                    isNameTag(tag) && tag.value ? (
                      <span
                        key={tag.key}
                        className="badge badge-outline badge-xs whitespace-nowrap font-mono font-semibold"
                      >
                        <FlipText>
                          {t("session.instanceName", { value: tag.value })}
                        </FlipText>
                      </span>
                    ) : isNameTag(tag) ? null : (
                      <span
                        key={tag.key}
                        className="badge badge-ghost badge-xs whitespace-nowrap font-mono text-base-content/60"
                      >
                        {formatTag(tag)}
                      </span>
                    ),
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => dismissSession(() => setSession(null))}
            >
              <Icon name="close" className="size-3.5" />
              <FlipText>{t("action.close")}</FlipText>
            </button>
          </div>
          <div className="min-h-0 flex-1 p-2">
            <Terminal
              mode="session"
              profile={selected}
              region={region}
              target={session.target}
              onEnded={() => dismissSession(() => setSession(null))}
              onAuthError={noteAuthFailure}
            />
          </div>
        </div>
      )}

      {/* Sign-in runs in-app so the output is visible and the exit can be
          watched — the pane stays open on exit so a failure is readable, and
          closes by itself once the profile checks out again. */}
      {signIn && (
        <div
          className={
            "pane-overlay fixed inset-0 z-50 flex flex-col bg-base-100" +
            (signInClosing ? " is-closing" : "")
          }
        >
          <div className="navbar border-b border-base-300/60 bg-base-200 px-4">
            <div className="flex-1">
              <h2 className="text-sm font-semibold">
                <FlipText>{t("signin.title", { name: signIn })}</FlipText>
              </h2>
              <p className="text-xs text-base-content/60">
                <FlipText>{t("signin.lead")}</FlipText>
              </p>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                dismissSignIn(() => {
                  setSignIn(null);
                  finishSignIn();
                })
              }
            >
              <Icon name="close" className="size-3.5" />
              <FlipText>{t("action.done")}</FlipText>
            </button>
          </div>
          <div className="min-h-0 flex-1 p-2">
            <Terminal
              mode="signin"
              profile={signIn}
              onEnded={finishSignIn}
              onAuthError={noteAuthFailure}
            />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Appends `incoming` to `existing`, skipping ids already present.
 *
 * Registrations changing between pages can repeat a node, which would also
 * collide on the React row key.
 */
function mergeById(
  existing: SsmInstance[],
  incoming: SsmInstance[],
): SsmInstance[] {
  const seen = new Set(existing.map((instance) => instance.instance_id));
  const merged = [...existing];

  for (const instance of incoming) {
    if (!seen.has(instance.instance_id)) {
      seen.add(instance.instance_id);
      merged.push(instance);
    }
  }

  return merged;
}

/** EC2's `Name` tag gets its own column, so it is identified once here and
 *  filtered out of the tag strip everywhere else. */
const isNameTag = (tag: InstanceTag) => tag.key.toLowerCase() === "name";

function nameOf(instance: SsmInstance): string | null {
  return instance.tags.find(isNameTag)?.value ?? null;
}

/** "Amazon Linux" + "2023" reads as "Amazon Linux 2023"; falls back through
 *  the platform type when SSM reports no name, and to an em dash when the
 *  instance reports nothing at all. */
function platformLabel(instance: SsmInstance): string {
  const name = instance.platform_name ?? instance.platform_type;
  const version = instance.platform_version;

  if (!name) return version ?? "—";
  if (!version || name.includes(version)) return name;
  return `${name} ${version}`;
}

function formatTag(tag: InstanceTag): string {
  return tag.value ? `${tag.key}=${tag.value}` : tag.key;
}

/** A copy affordance beside an address. Icon-only to keep the cell quiet;
 *  the check confirms the write landed before it fades back. */
function CopyAddress({ value, label }: { value: string; label: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const copy = () => {
    writeClipboard(value);
    setCopied(true);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1200);
  };

  return (
    <button
      type="button"
      className="rounded-sm p-0.5 text-base-content/40 transition-colors hover:text-primary"
      aria-label={copied ? t("action.copied") : label}
      title={copied ? t("action.copied") : label}
      onClick={copy}
    >
      <Icon name={copied ? "check" : "copy"} className="size-3" />
    </button>
  );
}

/** Shows the first few tags and folds the rest into a count. */
function TagList({
  tags,
  onTagClick,
}: {
  tags: InstanceTag[];
  onTagClick: (tag: string) => void;
}) {
  const t = useT();
  // Grey and borderless so a page of tags does not shout; hover lifts the
  // weight to signal that a tag is a filter you can apply. Badges are sized to
  // their text — no max width, no ellipsis — and stay single-line so every tag
  // shares one height and the row centres cleanly.
  const tagClass =
    "badge badge-ghost badge-xs cursor-pointer whitespace-nowrap font-mono " +
    "text-base-content/60 hover:font-semibold hover:text-base-content";

  return (
    <div className="flex flex-wrap items-center gap-1">
      <span className="mr-1 text-xs text-base-content/60">
        <FlipText>{t("tags.label")}</FlipText>
      </span>
      {tags.length === 0 && <span className="text-base-content/60">—</span>}
      {tags.slice(0, 3).map((tag) => {
        const label = formatTag(tag);
        return (
          <button
            key={tag.key}
            type="button"
            className={tagClass}
            title={t("tag.filter", { label })}
            onClick={() => onTagClick(label)}
          >
            {label}
          </button>
        );
      })}
      {tags.length > 3 && (
        <span
          className="badge badge-ghost badge-xs whitespace-nowrap text-base-content/60"
          title={tags.slice(3).map(formatTag).join(", ")}
        >
          +{tags.length - 3}
        </span>
      )}
    </div>
  );
}

function StatusBadge({
  status,
  lastPing,
}: {
  status: string | null;
  lastPing: string | null;
}) {
  const { t, lang } = useI18n();
  const online = status === "Online";
  const lost = status === "ConnectionLost";
  // `Online` / `ConnectionLost` are AWS's own values: shown as they come,
  // with the translated word only standing in when SSM reports nothing.
  const shown = status ?? t("status.unknown");
  const title = lastPing
    ? t("status.lastPing", {
        status: shown,
        ts: formatTimestamp(lastPing, lang),
      })
    : t("status.noPing", { status: shown });

  // The same language as the login page's install status: a checkbox and
  // words, nothing wrapped around them. Checked reads Online, the empty box
  // reads ConnectionLost, and the tooltip keeps the last ping either way.
  return (
    <span
      className="flex items-center gap-1.5 text-xs text-base-content/80"
      title={title}
    >
      <Icon
        name={online ? "checkSquare" : "square"}
        className={`size-3.5 ${
          online
            ? "text-success"
            : lost
              ? "text-warning"
              : "text-base-content/55"
        }`}
      />
      <FlipText>{shown}</FlipText>
    </span>
  );
}

function Field({
  label,
  value,
  mono,
}: {
  label: string;
  value: string | null;
  mono?: boolean;
}) {
  const text = value ?? "—";
  return (
    <div className="min-w-0">
      <dt className="text-xs text-base-content/60">
        <FlipText>{label}</FlipText>
      </dt>
      <dd
        className={`truncate text-sm ${mono ? "font-mono" : ""} ${
          value ? "" : "text-base-content/55"
        }`}
        title={text}
      >
        {text}
      </dd>
    </div>
  );
}
