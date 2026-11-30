import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";

import {
  checkProfile,
  connectCommand,
  effectiveRegion,
  getAwsEnv,
  kindLabel,
  listInstances,
  listProfiles,
  openConnectTerminal,
  searchInstances,
  type AwsEnv,
  type InstanceTag,
  type Profile,
  type ProfileCheck,
  type SsmInstance,
} from "./api";
import Terminal from "./components/Terminal";

/** Regions offered in the picker; the profile's own region is always added. */
const COMMON_REGIONS = [
  "ap-northeast-1",
  "ap-southeast-1",
  "ap-southeast-3",
  "eu-central-1",
  "eu-west-1",
  "us-east-1",
  "us-west-2",
];

type ActiveSession = { target: string; label: string };

/** Instances fetched per Load more click; also the API's maximum page size. */
const PAGE_SIZE = 50;

/** The computer's own timezone, as the webview resolves it. */
const TIMEZONE =
  Intl.DateTimeFormat().resolvedOptions().timeZone ?? "local time";

const ICONS = {
  refresh: ["M21 12a9 9 0 1 1-2.64-6.36L21 8", "M21 3v5h-5"],
  search: ["M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z", "m21 21-4.3-4.3"],
  close: ["M18 6 6 18", "M6 6l12 12"],
  chevronDown: ["m6 9 6 6 6-6"],
  terminal: ["M4 17l6-6-6-6", "M12 19h8"],
  checkCircle: ["M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0", "m9 12 2 2 4-4"],
  alertTriangle: [
    "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3",
    "M12 9v4",
    "M12 17h.01",
  ],
  minusCircle: ["M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0", "M8 12h8"],
  externalLink: [
    "M15 3h6v6",
    "M10 14 21 3",
    "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
  ],
} as const;

type IconName = keyof typeof ICONS;

function Icon({
  name,
  className = "size-4",
}: {
  name: IconName;
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

/** Formats an RFC3339 stamp in the computer's own timezone. */
function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "short",
    timeStyle: "medium",
  }).format(date);
}

/** Rust embeds UTC stamps in its note text; rewrite them to local time. */
function localizeNotes(text: string): string {
  return text.replace(
    /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z/g,
    (stamp) => formatTimestamp(stamp),
  );
}

export default function App() {
  const [env, setEnv] = useState<AwsEnv | null>(null);
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [check, setCheck] = useState<ProfileCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [regionChoice, setRegionChoice] = useState<string | null>(null);
  const [region, setRegion] = useState<string | null>(null);
  const [items, setItems] = useState<SsmInstance[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [instancesError, setInstancesError] = useState<string | null>(null);
  const [instancesBusy, setInstancesBusy] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [query, setQuery] = useState("");
  /** What was actually submitted; empty means browsing rather than searching. */
  const [activeQuery, setActiveQuery] = useState("");
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [signIn, setSignIn] = useState<string | null>(null);
  /** Instance whose terminal launch is awaiting confirmation. */
  const [pendingConnect, setPendingConnect] = useState<{
    target: string;
    label: string;
    command: string;
  } | null>(null);
  const [connectBusy, setConnectBusy] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  /** Bumped to make the readiness check run again without changing profile. */
  const [checkNonce, setCheckNonce] = useState(0);

  const profile = profiles?.find((p) => p.name === selected) ?? null;

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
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
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Switching profile drops any region picked for the previous one, along with
  // the search text and any open session or sign-in.
  useEffect(() => {
    setRegionChoice(null);
    setSession(null);
    setSignIn(null);
    setPendingConnect(null);
    setConnectError(null);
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

  // One effect owns instance data: it either opens the first window of the
  // browse list or runs a complete server-side search.
  useEffect(() => {
    // Nothing is listable until the profile is known to work — fetching with
    // credentials that cannot authenticate would only produce an error.
    if (!selected || !region || !check?.ready) {
      setItems(null);
      setCursor(null);
      setHasMore(false);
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
  // not-ready card would lose its own state every time it polled.
  useEffect(() => {
    setCheck(null);
  }, [selected]);

  useEffect(() => {
    if (!selected) return;

    let cancelled = false;
    checkProfile(selected)
      .then((result) => {
        if (!cancelled) setCheck(result);
      })
      .catch((cause) => {
        if (!cancelled) setError(String(cause));
      });

    return () => {
      cancelled = true;
    };
  }, [selected, checkNonce]);

  /** Re-runs the readiness check for the current profile. */
  const recheck = useCallback(
    () => setCheckNonce((nonce) => nonce + 1),
    [],
  );

  /** Resolves the command first, so the dialog shows exactly what will run. */
  const askConnect = async (target: string, label: string) => {
    if (!selected || !region) return;

    setConnectError(null);
    try {
      const command = await connectCommand(selected, region, target);
      setPendingConnect({ target, label, command });
    } catch (cause) {
      setError(String(cause));
    }
  };

  const confirmConnect = async () => {
    if (!pendingConnect || !selected || !region) return;

    setConnectBusy(true);
    setConnectError(null);
    try {
      await openConnectTerminal(selected, region, pendingConnect.target);
      setPendingConnect(null);
    } catch (cause) {
      setConnectError(String(cause));
    } finally {
      setConnectBusy(false);
    }
  };

  const regionOptions = useMemo(() => {
    const options = new Set(COMMON_REGIONS);
    if (profile?.region) options.add(profile.region);
    if (region) options.add(region);
    return [...options].sort();
  }, [profile?.region, region]);

  const canConnect = Boolean(check?.ready) && Boolean(region);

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
    } finally {
      setLoadingMore(false);
    }
  }, [selected, region, cursor, loadingMore]);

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

  /** Clicking a tag runs it as a search: `key=value` narrows to that tag, and
   *  trimming it down to just the value still matches. */
  const filterByTag = (tag: string) => {
    setQuery(tag);
    setActiveQuery(tag);
    setReloadNonce((nonce) => nonce + 1);
  };

  return (
    <div className="flex min-h-screen flex-col bg-base-100 text-base-content">
      <header className="navbar border-b border-base-300 bg-base-200 px-4">
        <div className="flex-1">
          <div>
            <h1 className="text-lg font-semibold leading-tight">SSM Manager</h1>
            <p className="text-xs text-base-content/60">
              AWS SSM sessions without the CLI
            </p>
          </div>
        </div>
        <div className="flex flex-none items-center gap-2">
          <ProfileMenu
            profiles={profiles}
            selected={selected}
            onSelect={setSelected}
          />
          <span className="badge badge-ghost badge-sm">
            {profiles?.length ?? 0} profiles
          </span>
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
                Refresh
              </>
            )}
          </button>
        </div>
      </header>

      <main className="flex-1 p-4">
        <section className="min-w-0 space-y-4">
          {error && (
            <div role="alert" className="alert alert-error alert-soft text-sm">
              <span>{error}</span>
            </div>
          )}

          {profiles === null && !error && (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-sm text-base-content/60">
              <span className="loading loading-spinner loading-md" />
              <span>Loading AWS profiles…</span>
            </div>
          )}

          {profiles && profiles.length === 0 && <EmptyState env={env} />}

          {profile && (
            <div className="card border border-base-300 bg-base-200">
              <div className="card-body gap-2 py-3">
                {/* One line: which profile, which account, whether it works.
                    Everything verbose sits behind the disclosure below, so the
                    instance list stays near the top. */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span className="font-mono text-sm font-medium">
                    {profile.name}
                  </span>
                  <span className="badge badge-outline badge-xs">
                    {kindLabel[profile.kind]}
                  </span>
                  {profile.account_id && (
                    <span className="font-mono text-base-content/70">
                      {profile.account_id}
                    </span>
                  )}
                  <span className="text-base-content/60">
                    {profile.region ?? "no region"}
                  </span>
                  <span className="flex items-center gap-1.5 text-base-content/80">
                    {check ? (
                      <span
                        className={`inline-block size-2 rounded-full ${
                          check.ready ? "bg-success" : "bg-warning"
                        }`}
                        aria-hidden="true"
                      />
                    ) : (
                      <span className="loading loading-spinner loading-xs" />
                    )}
                    {check ? check.headline : "Checking credentials…"}
                  </span>
                </div>

                <details className="collapse collapse-arrow border border-base-300 bg-base-100">
                  <summary className="collapse-title min-h-0 py-1.5 text-xs font-medium">
                    Profile details
                  </summary>
                  <div className="collapse-content px-3 pb-2">
                    {check && check.notes.length > 0 && (
                      <ul className="mb-2 ml-4 list-disc space-y-0.5 text-xs">
                        {check.notes.map((note) => (
                          <li key={note}>{localizeNotes(note)}</li>
                        ))}
                      </ul>
                    )}

                    <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      <Field label="Region" value={profile.region} mono />
                      <Field label="Account" value={profile.account_id} mono />
                      <Field
                        label="SSO role"
                        value={profile.sso_role_name}
                        mono
                      />
                      <Field
                        label="SSO session"
                        value={profile.sso_session}
                        mono
                      />
                      <Field
                        label="SSO region"
                        value={profile.sso_region}
                        mono
                      />
                      <Field
                        label="Login session"
                        value={profile.login_session}
                        mono
                        wide
                      />
                      <Field
                        label="Start URL"
                        value={profile.sso_start_url}
                        mono
                        wide
                      />
                      <Field
                        label="Role ARN"
                        value={profile.role_arn}
                        mono
                        wide
                      />
                      <Field
                        label="Source profile"
                        value={profile.source_profile}
                        mono
                      />
                    </dl>

                    <div className="divider my-1 text-xs">Defined in</div>
                    <ul className="space-y-0.5 text-xs text-base-content/70">
                      <li>
                        {profile.in_config ? "✓" : "—"} config{" "}
                        <span className="font-mono">{env?.config_path}</span>
                      </li>
                      <li>
                        {profile.in_credentials ? "✓" : "—"} credentials{" "}
                        <span className="font-mono">
                          {env?.credentials_path}
                        </span>
                      </li>
                    </ul>
                  </div>
                </details>
              </div>
            </div>
          )}

          {profile && !check && !error && (
            <div className="flex flex-col items-center justify-center gap-2 py-8 text-sm text-base-content/60">
              <span className="loading loading-spinner loading-md" />
              <span>Checking credentials for {profile.name}…</span>
            </div>
          )}

          {profile && check && !check.ready && (
            <NotReadyCard
              profile={profile}
              check={check}
              onSignIn={() => setSignIn(profile.name)}
            />
          )}

          {profile && region && check?.ready && (
            <div className="card border border-base-300 bg-base-200">
              <div className="card-body gap-3">
                <div className="flex items-baseline gap-2">
                  <h3 className="text-base font-semibold">
                    Managed instances
                  </h3>
                  {items && items.length > 0 && (
                    <span className="text-xs text-base-content/60">
                      {activeQuery
                        ? `${items.length} match${items.length === 1 ? "" : "es"}`
                        : hasMore
                          ? `${items.length}+ loaded`
                          : `${items.length}`}
                    </span>
                  )}
                </div>

                {/* One row: the field owns Search and Reset so region and
                    refresh keep their space, and the whole row is the form so
                    Enter in the field submits. It wraps as a unit rather than
                    squashing when the window gets narrow. */}
                <form
                  className="flex flex-wrap items-center gap-2"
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
                      placeholder="Search id, hostname, IP…"
                      aria-label="Search instances"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                    <button
                      type="submit"
                      className="btn btn-xs shrink-0"
                      disabled={instancesBusy}
                      title="Search the whole fleet"
                    >
                      {instancesBusy ? (
                        <span className="loading loading-spinner loading-xs" />
                      ) : (
                        <>
                          <Icon name="search" className="size-3" />
                          Search
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs shrink-0"
                      onClick={clearSearch}
                      title="Clear the search and return to the full list"
                    >
                      <Icon name="close" className="size-3" />
                      Reset
                    </button>
                  </div>

                  <select
                    className="select select-bordered select-sm shrink-0"
                    aria-label="Region"
                    value={regionChoice || region || ""}
                    onChange={(event) =>
                      setRegionChoice(event.target.value || null)
                    }
                  >
                    <option value="">Auto</option>
                    {regionOptions.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    className="btn btn-sm shrink-0"
                    onClick={() => setReloadNonce((nonce) => nonce + 1)}
                    disabled={instancesBusy}
                    title="Reload the current list"
                  >
                    {instancesBusy ? (
                      <span className="loading loading-spinner loading-xs" />
                    ) : (
                      <>
                        <Icon name="refresh" className="size-3.5" />
                        Refresh
                      </>
                    )}
                  </button>
                </form>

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
                      {activeQuery
                        ? `Searching for “${activeQuery}”`
                        : `Listing instances in ${region}`}
                    </span>
                  </div>
                )}

                {!instancesBusy && !activeQuery && items?.length === 0 && (
                  <p className="text-sm text-base-content/60">
                    No SSM-managed instances in {region}.
                  </p>
                )}

                {!instancesBusy && activeQuery && items?.length === 0 && (
                  <p className="text-sm text-base-content/60">
                    No instances match “{activeQuery}”.
                  </p>
                )}

                {items && items.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="table table-sm">
                      <thead>
                        <tr>
                          <th title="Hover a status to see its last ping time">
                            Status
                          </th>
                          <th>Name</th>
                          <th>Instance</th>
                          <th>IP</th>
                          <th>Platform</th>
                          <th />
                        </tr>
                      </thead>
                      {items.map((instance) => (
                        <tbody
                          key={instance.instance_id}
                          className="group"
                        >
                          <tr className="group-hover:bg-base-300">
                            <td rowSpan={2} className="align-middle">
                              <StatusBadge
                                status={instance.ping_status}
                                lastPing={instance.last_ping}
                              />
                            </td>
                            <td
                              rowSpan={2}
                              className="max-w-[10rem] truncate align-middle text-xs"
                            >
                              {nameOf(instance) ?? (
                                <span className="text-base-content/40">
                                  —
                                </span>
                              )}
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
                            </td>
                            <td
                              rowSpan={2}
                              className="align-middle font-mono text-xs"
                            >
                              {instance.ip_address ?? "—"}
                            </td>
                            <td
                              rowSpan={2}
                              className="max-w-[12rem] truncate align-middle text-xs"
                            >
                              {instance.platform_name ??
                                instance.platform_type ??
                                "—"}
                            </td>
                            <td rowSpan={2} className="align-middle">
                              <div className="flex flex-wrap gap-1">
                                <button
                                  type="button"
                                  className="btn btn-xs btn-primary"
                                  disabled={!canConnect}
                                  title={
                                    canConnect
                                      ? "Open a shell on this instance"
                                      : (check?.headline ?? "Not ready")
                                  }
                                  onClick={() =>
                                    setSession({
                                      target: instance.instance_id,
                                      label:
                                        instance.computer_name ??
                                        instance.instance_id,
                                    })
                                  }
                                >
                                  <Icon name="terminal" className="size-3" />
                                  Connect
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-outline btn-xs"
                                  disabled={!canConnect}
                                  title={
                                    canConnect
                                      ? "Open this session in your default terminal instead"
                                      : (check?.headline ?? "Not ready")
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
                                  Terminal
                                </button>
                              </div>
                            </td>
                          </tr>
                          <tr className="group-hover:bg-base-300">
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
                          {`Load more (${PAGE_SIZE} at a time)`}
                        </>
                      )}
                    </button>
                  </div>
                )}

                {items && items.length > 0 && (
                  <p className="text-xs text-base-content/50">
                    SSM-managed nodes only — stopped, terminated and
                    never-registered EC2 instances are not listed. Times shown
                    in <span className="font-mono">{TIMEZONE}</span>.
                  </p>
                )}
              </div>
            </div>
          )}
        </section>
      </main>

      {session && selected && region && (
        <div className="fixed inset-0 z-50 flex flex-col bg-base-100">
          <div className="navbar border-b border-base-300 bg-base-200 px-4">
            <div className="flex-1">
              <h2 className="text-sm font-semibold">{session.label}</h2>
              <p className="font-mono text-xs text-base-content/60">
                {selected} · {region} · {session.target}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setSession(null)}
            >
              <Icon name="close" className="size-3.5" />
              Close
            </button>
          </div>
          <div className="min-h-0 flex-1 p-2">
            <Terminal
              mode="session"
              profile={selected}
              region={region}
              target={session.target}
              onEnded={() => setSession(null)}
            />
          </div>
        </div>
      )}

      {/* Sign-in runs in-app so the output is visible and the exit can be
          watched — the pane stays open on exit so a failure is readable. */}
      {signIn && (
        <div className="fixed inset-0 z-50 flex flex-col bg-base-100">
          <div className="navbar border-b border-base-300 bg-base-200 px-4">
            <div className="flex-1">
              <h2 className="text-sm font-semibold">Sign in — {signIn}</h2>
              <p className="text-xs text-base-content/60">
                The command runs here; when it finishes, close this pane.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setSignIn(null);
                recheck();
              }}
            >
              <Icon name="close" className="size-3.5" />
              Done
            </button>
          </div>
          <div className="min-h-0 flex-1 p-2">
            <Terminal
              mode="signin"
              profile={signIn}
              onEnded={() => recheck()}
            />
          </div>
        </div>
      )}

      {/* Confirmation before anything leaves the app: this hands the command
          to another application, so the user sees exactly what will run. */}
      {pendingConnect && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/50"
            aria-hidden="true"
            onClick={() => {
              if (!connectBusy) setPendingConnect(null);
            }}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Connect in your default terminal"
            className="relative w-full max-w-md rounded-box border border-base-300 bg-base-100 p-5 shadow-xl"
          >
            <h3 className="text-base font-semibold">
              Connect in your default terminal?
            </h3>
            <p className="mt-2 text-sm text-base-content/70">
              This starts the terminal application your operating system has set
              as default, and runs:
            </p>
            <pre className="mt-2 overflow-x-auto rounded-box bg-base-200 p-3 text-left font-mono text-sm">
              {pendingConnect.command}
            </pre>
            <p className="mt-2 text-xs text-base-content/60">
              The session runs outside this app — closing the terminal ends it.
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
                onClick={() => setPendingConnect(null)}
                disabled={connectBusy}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void confirmConnect()}
                disabled={connectBusy}
              >
                {connectBusy ? (
                  <span className="loading loading-spinner loading-xs" />
                ) : (
                  <Icon name="externalLink" className="size-4" />
                )}
                Open terminal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ProfileMenu({
  profiles,
  selected,
  onSelect,
}: {
  profiles: Profile[] | null;
  selected: string | null;
  onSelect: (name: string) => void;
}) {
  const active = profiles?.find((p) => p.name === selected) ?? null;

  return (
    <div className="dropdown dropdown-end">
      <div
        tabIndex={0}
        role="button"
        className="btn btn-sm gap-1.5"
        title={
          active
            ? `${active.name} (${kindLabel[active.kind]})`
            : "No profile selected"
        }
      >
        <span className="max-w-[9rem] truncate font-mono">
          {active ? active.name : "No profile"}
        </span>
        <Icon name="chevronDown" className="size-3 opacity-60" />
      </div>
      <ul
        tabIndex={0}
        className="menu dropdown-content z-50 mt-2 w-64 rounded-box bg-base-200 p-2 shadow-lg"
      >
        <li className="menu-title">Profiles</li>
        {profiles?.map((p) => (
          <li key={p.name}>
            <button
              type="button"
              className={p.name === selected ? "menu-active" : undefined}
              onClick={() => onSelect(p.name)}
            >
              <span className="truncate font-mono">{p.name}</span>
              <span className="badge badge-ghost badge-xs ml-auto">
                {kindLabel[p.kind]}
              </span>
            </button>
          </li>
        ))}
        {profiles === null && (
          <li>
            <span className="flex items-center gap-2 text-xs text-base-content/60">
              <span className="loading loading-spinner loading-xs" />
              Loading profiles…
            </span>
          </li>
        )}
        {profiles?.length === 0 && (
          <li>
            <span className="text-xs text-base-content/60">
              No profiles found
            </span>
          </li>
        )}
      </ul>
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

function formatTag(tag: InstanceTag): string {
  return tag.value ? `${tag.key}=${tag.value}` : tag.key;
}

/** Shows the first few tags and folds the rest into a count. */
function TagList({
  tags,
  onTagClick,
}: {
  tags: InstanceTag[];
  onTagClick: (tag: string) => void;
}) {
  // Grey and borderless so a page of tags does not shout; hover lifts the
  // weight to signal that a tag is a filter you can apply. Badges are sized to
  // their text — no max width, no ellipsis — and stay single-line so every tag
  // shares one height and the row centres cleanly.
  const tagClass =
    "badge badge-ghost badge-xs cursor-pointer whitespace-nowrap font-mono " +
    "text-base-content/40 hover:font-semibold hover:text-base-content";

  return (
    <div className="flex flex-wrap items-center gap-1">
      <span className="mr-1 text-xs text-base-content/40">Tags</span>
      {tags.length === 0 && <span className="text-base-content/40">—</span>}
      {tags.slice(0, 3).map((tag) => {
        const label = formatTag(tag);
        return (
          <button
            key={tag.key}
            type="button"
            className={tagClass}
            title={`Filter by ${label}`}
            onClick={() => onTagClick(label)}
          >
            {label}
          </button>
        );
      })}
      {tags.length > 3 && (
        <span
          className="badge badge-ghost badge-xs whitespace-nowrap text-base-content/40"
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
  const tone =
    status === "Online"
      ? "badge-success"
      : status === "ConnectionLost"
        ? "badge-warning"
        : "badge-ghost";

  const icon =
    status === "Online"
      ? "checkCircle"
      : status === "ConnectionLost"
        ? "alertTriangle"
        : "minusCircle";

  // Last ping lives on the status rather than in its own column; hovering the
  // badge is a much bigger target than a timestamp would be.
  return (
    <span
      className={`badge badge-sm ${tone}`}
      title={
        lastPing
          ? `Last ping ${formatTimestamp(lastPing)}`
          : "No ping recorded"
      }
    >
      <Icon name={icon} className="size-3" />
      {status ?? "unknown"}
    </span>
  );
}

function Field({
  label,
  value,
  mono,
  wide,
}: {
  label: string;
  value: string | null;
  mono?: boolean;
  wide?: boolean;
}) {
  const text = value ?? "—";
  return (
    <div className={wide ? "min-w-0 sm:col-span-2" : "min-w-0"}>
      <dt className="text-xs text-base-content/60">{label}</dt>
      <dd
        className={`truncate text-sm ${mono ? "font-mono" : ""} ${
          value ? "" : "text-base-content/40"
        }`}
        title={text}
      >
        {text}
      </dd>
    </div>
  );
}

/**
 * Shown instead of the instance list when a profile cannot authenticate — an
 * incomplete profile, an expired SSO or `aws login` token, or a broken
 * assume-role chain. Listing would only return an error, so the space is
 * spent on the fix instead.
 */
function NotReadyCard({
  profile,
  check,
  onSignIn,
}: {
  profile: Profile;
  check: ProfileCheck;
  onSignIn: () => void;
}) {
  return (
    <div className="card border border-base-300 bg-base-200">
      <div className="card-body items-center gap-3 py-8 text-center">
        <Icon name="alertTriangle" className="size-8 text-warning" />

        <div className="space-y-1">
          <h3 className="card-title justify-center">{check.headline}</h3>
          <p className="max-w-lg text-sm text-base-content/70">
            <span className="font-mono">{profile.name}</span> is a{" "}
            <span className="font-mono">{kindLabel[profile.kind]}</span>{" "}
            profile and cannot authenticate yet.
          </p>
        </div>

        {/* Steps replace the notes here: the headline already states what is
            wrong, and the notes repeat the same commands the steps give. */}
        {check.sign_in_steps.length > 0 && (
          <ol className="w-full max-w-lg space-y-2 text-left text-sm">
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

        {check.launch_command && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onSignIn}
          >
            <Icon name="terminal" className="size-4" />
            Sign in here
          </button>
        )}
      </div>
    </div>
  );
}

function EmptyState({ env }: { env: AwsEnv | null }) {
  return (
    <div role="alert" className="alert alert-info alert-soft">
      <div>
        <p className="text-sm font-medium">No AWS profiles found</p>
        <p className="mt-1 text-xs">
          Create one with <span className="font-mono">aws configure</span> or{" "}
          <span className="font-mono">aws configure sso</span>, then refresh.
        </p>
        {env && (
          <p className="mt-2 font-mono text-xs text-base-content/60">
            {env.config_path}
          </p>
        )}
      </div>
    </div>
  );
}
