import { Channel, invoke } from "@tauri-apps/api/core";

export type ProfileKind =
  | "login"
  | "static"
  | "sso"
  | "sso-session"
  | "assume-role"
  | "incomplete";

export type Profile = {
  name: string;
  kind: ProfileKind;
  region: string | null;
  sso_start_url: string | null;
  sso_region: string | null;
  sso_session: string | null;
  sso_account_id: string | null;
  sso_role_name: string | null;
  account_id: string | null;
  login_session: string | null;
  role_arn: string | null;
  source_profile: string | null;
  credential_source: string | null;
  has_static_credentials: boolean;
  in_config: boolean;
  in_credentials: boolean;
};

export type AwsEnv = {
  config_path: string;
  credentials_path: string;
  config_exists: boolean;
  credentials_exists: boolean;
};

export type ProfileCheck = {
  name: string;
  kind: ProfileKind;
  ready: boolean;
  headline: string;
  notes: string[];
  /** Ordered, kind-specific instructions for authenticating this profile. */
  sign_in_steps: string[];
  /** Command the sign-in button runs, or null when there is none to run. */
  launch_command: string | null;
  token_expires_at: string | null;
};

export type InstanceTag = {
  key: string;
  value: string | null;
};

export type SsmInstance = {
  instance_id: string;
  computer_name: string | null;
  ip_address: string | null;
  /** Public address when the instance has one; SSM reports only the private IP. */
  public_ip: string | null;
  platform_type: string | null;
  platform_name: string | null;
  platform_version: string | null;
  ping_status: string | null;
  last_ping: string | null;
  agent_version: string | null;
  iam_role: string | null;
  resource_type: string | null;
  /** EC2 tags, fetched separately — SSM's own API returns none. */
  tags: InstanceTag[];
};

export type InstancePage = {
  items: SsmInstance[];
  /** Opaque cursor for the next window; null when the fleet is exhausted. */
  next_cursor: string | null;
};

export const getAwsEnv = () => invoke<AwsEnv>("aws_env");

export const listProfiles = () => invoke<Profile[]>("list_profiles");

/** `lang` rides along so the readiness prose comes back already localized. */
export const checkProfile = (name: string, lang: string) =>
  invoke<ProfileCheck>("check_profile", { name, lang });

/** Deletes the profile's cached session tokens — the effect of
 *  `aws sso logout` — resolving to how many cache files were removed. */
export const logoutProfile = (name: string) =>
  invoke<number>("logout_profile", { name });

/** A tool found (or not) on this machine, with its version when it reports one. */
export type Tool = {
  installed: boolean;
  version: string | null;
};

export type DependencyInfo = {
  /** `std::env::consts::OS`: "linux" | "macos" | "windows" | … */
  os: string;
  /** `std::env::consts::ARCH`, e.g. "x86_64". */
  arch: string;
  /** Distribution id from /etc/os-release ("ubuntu", "amzn", …), else null. */
  distro_id: string | null;
  /** `ID_LIKE` from /etc/os-release ("debian", "rhel fedora", …), else null. */
  distro_like: string | null;
  /** Human label, e.g. "Ubuntu 24.04.1 LTS". */
  distro_pretty: string | null;
  aws_cli: Tool;
  ssm_plugin: Tool;
};

/** Installed tools plus OS/arch, so the login view can offer install links. */
export const dependencyInfo = () => invoke<DependencyInfo>("dependency_info");

/** Opens one of the AWS docs/download URLs in the system browser. */
export const openUrl = (url: string) => invoke<void>("open_url", { url });

/** Resolved in Rust so the UI and the API calls cannot disagree on region. */
export const effectiveRegion = (profile: string | null, selected: string | null) =>
  invoke<string>("effective_region", { profile, selected });

/** The regions the profile's account can use, read after sign-in. Rejects
 *  when the policy refuses both discovery paths; the picker then keeps its
 *  bundled list rather than surfacing an error for a convenience feature. */
export const listRegions = (profile: string) =>
  invoke<string[]>("list_regions", { profile });

/** One window of instances; pass `cursor` back to continue. */
export const listInstances = (
  profile: string,
  region: string | null,
  cursor: string | null,
  limit: number,
) => invoke<InstancePage>("list_instances", { profile, region, cursor, limit });

/** Complete results — the backend pages the whole fleet itself. */
export const searchInstances = (
  profile: string,
  region: string | null,
  query: string,
) => invoke<SsmInstance[]>("search_instances", { profile, region, query });

/** Runs the profile's sign-in command in an in-app terminal.
 *
 *  The profile *name* is sent, not the command — Rust rebuilds it from
 *  configuration and refuses names that are not shell-safe. */
export const runSignIn = (profile: string, onOutput: Channel<ArrayBuffer>) =>
  invoke<string>("run_sign_in", { profile, onOutput });

/** The `aws ssm start-session` command a terminal would run. Pure, so it can
 *  be shown in the confirmation dialog before anything is launched. */
export const connectCommand = (
  profile: string,
  region: string,
  target: string,
) => invoke<string>("connect_command", { profile, region, target });

/** Opens the OS default terminal with that session command.
 *
 *  The three identifiers are sent, never the command — Rust rebuilds it from
 *  the same validated inputs. */
export const openConnectTerminal = (
  profile: string,
  region: string,
  target: string,
) => invoke<void>("open_connect_terminal", { profile, region, target });

/** Resolves to the session id once the plugin is running. */
export const startSession = (
  profile: string,
  region: string,
  target: string,
  onOutput: Channel<ArrayBuffer>,
) =>
  invoke<string>("start_session", { profile, region, target, onOutput });

/** The event the backend emits when a watched session's link changes.
 *  The payload carries the pty id, so each pane filters on its own. */
export const CONNECTION_EVENT = "ssm-connection-status";

/** What one background probe proved about a live session's link.
 *  Mirrors `aws::monitor::Link`; `dead` means AWS no longer lists it. */
export type Link = "ok" | "dead" | "unreachable" | "auth";

export type ConnectionChange = {
  id: string;
  state: Link;
  /** Human wording for the failure; absent while healthy. */
  detail?: string;
};

/** What one background probe proved about the profile's reachability.
 *  Mirrors `ProbeState`; a refusal AWS *answered* still reports `ok`,
 *  because reachability is proven either way. */
export type ProbeState = "ok" | "unreachable" | "auth";

export type ProbeResult = {
  state: ProbeState;
  detail?: string;
};

/** One cheap call that proves this profile can talk to AWS right now. */
export const probeAws = (profile: string, region: string | null) =>
  invoke<ProbeResult>("probe_aws", { profile, region });

export const ptyWrite = (sessionId: string, data: string) =>
  invoke<void>("pty_write", { sessionId, data });

export const ptyResize = (sessionId: string, cols: number, rows: number) =>
  invoke<void>("pty_resize", { sessionId, cols, rows });

export const ptyKill = (sessionId: string) =>
  invoke<void>("pty_kill", { sessionId });

/**
 * True when a failed call means the credentials stopped working rather than
 * the request being wrong — expired SSO or `aws login` tokens, bad static
 * keys, a broken assume-role chain. Matches the strings `client::explain()`
 * in Rust produces plus the raw AWS SDK codes it quotes.
 *
 * Call sites use this to re-run `check_profile`, which flips the app to the
 * login page when the session is really gone.
 */
export function isAuthError(message: string): boolean {
  return /expiredtoken|invalidclienttokenid|signaturedoesnotmatch|unrecognizedclientexception|invalidsignatureexception|refresh token has expired|not usable|unable to locate credentials|security token|unauthenticated|credentials.*not (?:found|valid)/i.test(
    message,
  );
}
