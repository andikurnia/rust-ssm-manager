import { useCallback, useEffect, useState } from "react";

import {
  checkProfile,
  getAwsEnv,
  kindLabel,
  listProfiles,
  type AwsEnv,
  type Profile,
  type ProfileCheck,
} from "./api";

export default function App() {
  const [env, setEnv] = useState<AwsEnv | null>(null);
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [check, setCheck] = useState<ProfileCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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

  const profile = profiles?.find((p) => p.name === selected) ?? null;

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

      <main className="grid flex-1 gap-4 p-4 lg:grid-cols-[18rem_1fr]">
        <aside className="min-w-0">
          <ul className="menu menu-sm w-full rounded-box bg-base-200">
            <li className="menu-title">Profiles</li>
            {profiles?.map((p) => (
              <li key={p.name}>
                <button
                  type="button"
                  className={p.name === selected ? "menu-active" : undefined}
                  onClick={() => setSelected(p.name)}
                >
                  <span className="truncate">{p.name}</span>
                  <span className="badge badge-ghost badge-xs ml-auto">
                    {kindLabel[p.kind]}
                  </span>
                </button>
              </li>
            ))}
            {profiles?.length === 0 && (
              <li>
                <span className="text-xs text-base-content/60">
                  No profiles found
                </span>
              </li>
            )}
          </ul>
        </aside>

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
                <h2 className="card-title">
                  <span className="font-mono">{profile.name}</span>
                  <span className="badge badge-outline badge-sm">
                    {kindLabel[profile.kind]}
                  </span>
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

                <p className="text-xs text-base-content/50">
                  Next slice: browse accounts and SSM instances for this
                  profile.
                </p>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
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
