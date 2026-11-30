import { invoke } from "@tauri-apps/api/core";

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
  token_expires_at: string | null;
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
