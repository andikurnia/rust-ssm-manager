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

export const kindLabel: Record<ProfileKind, string> = {
  login: "aws login",
  static: "access keys",
  sso: "SSO",
  "sso-session": "SSO session",
  "assume-role": "assume role",
  incomplete: "incomplete",
};

export const getAwsEnv = () => invoke<AwsEnv>("aws_env");

export const listProfiles = () => invoke<Profile[]>("list_profiles");

export const checkProfile = (name: string) =>
  invoke<ProfileCheck>("check_profile", { name });

/** Resolved in Rust so the UI and the API calls cannot disagree on region. */
export const effectiveRegion = (profile: string | null, selected: string | null) =>
  invoke<string>("effective_region", { profile, selected });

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

export const ptyWrite = (sessionId: string, data: string) =>
  invoke<void>("pty_write", { sessionId, data });

export const ptyResize = (sessionId: string, cols: number, rows: number) =>
  invoke<void>("pty_resize", { sessionId, cols, rows });

export const ptyKill = (sessionId: string) =>
  invoke<void>("pty_kill", { sessionId });
