import { useCallback, useEffect, useMemo, useState } from "react";

import {
  checkProfile,
  effectiveRegion,
  getAwsEnv,
  kindLabel,
  listInstances,
  listProfiles,
  type AwsEnv,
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

/** Rows per page in the instance table. */
const PAGE_SIZE = 25;

export default function App() {
  const [env, setEnv] = useState<AwsEnv | null>(null);
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [check, setCheck] = useState<ProfileCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [regionChoice, setRegionChoice] = useState<string | null>(null);
  const [region, setRegion] = useState<string | null>(null);
  const [instances, setInstances] = useState<SsmInstance[] | null>(null);
  const [instancesError, setInstancesError] = useState<string | null>(null);
  const [instancesBusy, setInstancesBusy] = useState(false);
  const [instancesNonce, setInstancesNonce] = useState(0);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [session, setSession] = useState<ActiveSession | null>(null);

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
  // the search text and any open session.
  useEffect(() => {
    setRegionChoice(null);
    setSession(null);
    setQuery("");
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

  useEffect(() => {
    if (!selected || !region) {
      setInstances(null);
      return;
    }

    let cancelled = false;
    setInstancesBusy(true);
    setInstancesError(null);
    listInstances(selected, region)
      .then((found) => {
        if (!cancelled) setInstances(found);
      })
      .catch((cause) => {
        if (!cancelled) {
          setInstances(null);
          setInstancesError(String(cause));
        }
      })
      .finally(() => {
        if (!cancelled) setInstancesBusy(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selected, region, instancesNonce]);

  useEffect(() => {
    if (!selected) {
      setCheck(null);
      return;
    }

    let cancelled = false;
    setCheck(null);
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
  }, [selected]);

  const regionOptions = useMemo(() => {
    const options = new Set(COMMON_REGIONS);
    if (profile?.region) options.add(profile.region);
    if (region) options.add(region);
    return [...options].sort();
  }, [profile?.region, region]);

  const canConnect = Boolean(check?.ready) && Boolean(region);

  const visibleInstances = useMemo(() => {
    if (!instances) return null;

    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return instances;

    return instances.filter((instance) => matchesTerms(instance, terms));
  }, [instances, query]);

  // A new search or a different target list starts back at page one.
  useEffect(() => {
    setPage(1);
  }, [query, selected, region]);

  const pageCount = Math.max(
    1,
    Math.ceil((visibleInstances?.length ?? 0) / PAGE_SIZE),
  );
  // Clamp in render as well, so a list that shrinks past the current page
  // never leaves us pointing at a page that no longer exists.
  const currentPage = Math.min(page, pageCount);
  const pageItems =
    visibleInstances?.slice(
      (currentPage - 1) * PAGE_SIZE,
      currentPage * PAGE_SIZE,
    ) ?? [];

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
              "Refresh"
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

          {profiles && profiles.length === 0 && <EmptyState env={env} />}

          {profile && (
            <div className="card border border-base-300 bg-base-200">
              <div className="card-body gap-4">
                <h2 className="card-title flex-wrap">
                  <span className="font-mono">{profile.name}</span>
                  <span className="badge badge-outline badge-sm">
                    {kindLabel[profile.kind]}
                  </span>
                  {profile.account_id && (
                    <span className="badge badge-ghost badge-sm font-mono">
                      account {profile.account_id}
                    </span>
                  )}
                </h2>

                {check ? (
                  <div
                    role="alert"
                    className={`alert alert-soft ${check.ready ? "alert-success" : "alert-warning"}`}
                  >
                    <div>
                      <p className="text-sm font-medium">{check.headline}</p>
                      {check.notes.length > 0 && (
                        <ul className="mt-1 ml-4 list-disc space-y-1 text-xs">
                          {check.notes.map((note) => (
                            <li key={note}>{note}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-xs text-base-content/60">
                    <span className="loading loading-spinner loading-xs" />
                    Checking credentials
                  </div>
                )}

                <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  <Field label="Region" value={profile.region} mono />
                  <Field label="Account" value={profile.account_id} mono />
                  <Field label="SSO role" value={profile.sso_role_name} mono />
                  <Field
                    label="SSO session"
                    value={profile.sso_session}
                    mono
                  />
                  <Field label="SSO region" value={profile.sso_region} mono />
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
                  <Field label="Role ARN" value={profile.role_arn} mono wide />
                  <Field
                    label="Source profile"
                    value={profile.source_profile}
                    mono
                  />
                </dl>

                <div className="divider my-0 text-xs">Defined in</div>
                <ul className="space-y-1 text-xs text-base-content/70">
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
            </div>
          )}

          {profile && region && (
            <div className="card border border-base-300 bg-base-200">
              <div className="card-body gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-baseline gap-2">
                    <h3 className="text-base font-semibold">
                      Managed instances
                    </h3>
                    {instances && instances.length > 0 && (
                      <span className="text-xs text-base-content/60">
                        {visibleInstances &&
                        visibleInstances.length !== instances.length
                          ? `${visibleInstances.length} of ${instances.length}`
                          : `${instances.length}`}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="input input-sm input-bordered flex items-center gap-2">
                      <svg
                        className="size-3.5 shrink-0 opacity-60"
                        viewBox="0 0 20 20"
                        fill="currentColor"
                        aria-hidden="true"
                      >
                        <path
                          fillRule="evenodd"
                          d="M9 3.5a5.5 5.5 0 103.4 9.83l2.64 2.64a.75.75 0 101.06-1.06l-2.64-2.64A5.5 5.5 0 009 3.5zM6.5 9a2.5 2.5 0 115 0 2.5 2.5 0 01-5 0z"
                          clipRule="evenodd"
                        />
                      </svg>
                      <input
                        type="search"
                        className="grow"
                        placeholder="Search id, hostname, IP…"
                        aria-label="Search instances"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                      />
                    </label>
                    <select
                      className="select select-bordered select-sm"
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
                      className="btn btn-sm"
                      onClick={() => setInstancesNonce((n) => n + 1)}
                      disabled={instancesBusy}
                    >
                      {instancesBusy ? (
                        <span className="loading loading-spinner loading-xs" />
                      ) : (
                        "Refresh"
                      )}
                    </button>
                  </div>
                </div>

                {instancesError && (
                  <div
                    role="alert"
                    className="alert alert-error alert-soft text-sm"
                  >
                    <span>{instancesError}</span>
                  </div>
                )}

                {instancesBusy && !instances && (
                  <div className="flex items-center gap-2 text-xs text-base-content/60">
                    <span className="loading loading-spinner loading-xs" />
                    Listing instances in {region}
                  </div>
                )}

                {!instancesBusy && instances?.length === 0 && (
                  <p className="text-sm text-base-content/60">
                    No SSM-managed instances in {region}.
                  </p>
                )}

                {!instancesBusy &&
                  instances &&
                  instances.length > 0 &&
                  visibleInstances?.length === 0 && (
                    <p className="text-sm text-base-content/60">
                      No instances match “{query.trim()}”.
                    </p>
                  )}

                {pageItems.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="table table-sm">
                      <thead>
                        <tr>
                          <th>Status</th>
                          <th>Instance</th>
                          <th>Hostname</th>
                          <th>IP</th>
                          <th>Platform</th>
                          <th>Last ping</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {pageItems.map((instance) => (
                          <tr key={instance.instance_id}>
                            <td>
                              <StatusBadge status={instance.ping_status} />
                            </td>
                            <td className="font-mono text-xs">
                              {instance.instance_id}
                            </td>
                            <td className="max-w-[12rem] truncate text-xs">
                              {instance.computer_name ?? "—"}
                            </td>
                            <td className="font-mono text-xs">
                              {instance.ip_address ?? "—"}
                            </td>
                            <td className="max-w-[12rem] truncate text-xs">
                              {instance.platform_name ??
                                instance.platform_type ??
                                "—"}
                            </td>
                            <td className="text-xs">
                              {instance.last_ping ?? "—"}
                            </td>
                            <td>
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
                                Connect
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {pageCount > 1 && (
                  <div className="join flex justify-center">
                    <button
                      type="button"
                      className="btn join-item btn-sm"
                      disabled={currentPage <= 1}
                      onClick={() => setPage(currentPage - 1)}
                    >
                      « Prev
                    </button>
                    <span className="btn join-item btn-sm btn-disabled">
                      Page {currentPage} of {pageCount}
                    </span>
                    <button
                      type="button"
                      className="btn join-item btn-sm"
                      disabled={currentPage >= pageCount}
                      onClick={() => setPage(currentPage + 1)}
                    >
                      Next »
                    </button>
                  </div>
                )}

                {instances && instances.length > 0 && (
                  <p className="text-xs text-base-content/50">
                    SSM-managed nodes only — stopped, terminated and
                    never-registered EC2 instances are not listed.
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
              Close
            </button>
          </div>
          <div className="min-h-0 flex-1 p-2">
            <Terminal
              profile={selected}
              region={region}
              target={session.target}
              onEnded={() => setSession(null)}
            />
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
        <svg
          className="size-3 opacity-60"
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.17l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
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
            <span className="text-xs text-base-content/60">Loading…</span>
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

/** Every whitespace-separated term must appear in some searchable field. */
function matchesTerms(instance: SsmInstance, terms: string[]): boolean {
  const haystack = [
    instance.instance_id,
    instance.computer_name ?? "",
    instance.ip_address ?? "",
    instance.platform_name ?? "",
    instance.platform_type ?? "",
    instance.platform_version ?? "",
    instance.iam_role ?? "",
    instance.resource_type ?? "",
  ]
    .join(" ")
    .toLowerCase();

  return terms.every(
    (term) => haystack.includes(term) || isSubsequence(term, haystack),
  );
}

/**
 * Loose fallback so `web01` still finds `web-server-01` when the exact
 * substring is absent.
 */
function isSubsequence(needle: string, haystack: string): boolean {
  if (needle.length === 0) return true;

  let index = 0;
  for (const character of haystack) {
    if (character === needle[index]) {
      index += 1;
      if (index === needle.length) return true;
    }
  }
  return false;
}

function StatusBadge({ status }: { status: string | null }) {
  const tone =
    status === "Online"
      ? "badge-success"
      : status === "ConnectionLost"
        ? "badge-warning"
        : "badge-ghost";

  return (
    <span className={`badge badge-sm ${tone}`}>{status ?? "unknown"}</span>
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
