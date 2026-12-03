import type { MockScenario } from "./mock-tauri";

/** A ready `aws login` profile, with a plausible fleet behind it. */
export function readyScenario(): MockScenario {
  return {
    env: {
      config_path: "/home/dev/.aws/config",
      credentials_path: "/home/dev/.aws/credentials",
      config_exists: true,
      credentials_exists: true,
    },
    profiles: [
      {
        name: "default",
        kind: "login",
        region: "ap-northeast-1",
        sso_start_url: null,
        sso_region: null,
        sso_session: null,
        sso_account_id: null,
        sso_role_name: null,
        account_id: "123456789012",
        login_session: "arn:aws:iam::123456789012:user/dev",
        role_arn: null,
        source_profile: null,
        credential_source: null,
        has_static_credentials: false,
        in_config: true,
        in_credentials: false,
      },
      {
        name: "prod-sso",
        kind: "sso-session",
        region: "eu-west-1",
        sso_start_url: "https://corp.awsapps.com/start",
        sso_region: "eu-west-1",
        sso_session: "corp",
        sso_account_id: "999999999999",
        sso_role_name: "Admin",
        account_id: "999999999999",
        login_session: null,
        role_arn: null,
        source_profile: null,
        credential_source: null,
        has_static_credentials: false,
        in_config: true,
        in_credentials: false,
      },
    ],
    checks: {
      default: {
        name: "default",
        kind: "login",
        ready: true,
        headline: "Signed in with `aws login`",
        notes: ["Access token valid until 2100-01-01T00:00:00Z."],
        sign_in_steps: [],
        launch_command: "aws login --profile default",
        token_expires_at: "2100-01-01T00:00:00Z",
      },
      "prod-sso": {
        name: "prod-sso",
        kind: "sso-session",
        ready: false,
        headline: "Not logged in",
        notes: ["No cached SSO token for this start URL."],
        sign_in_steps: ["Run `aws sso login --sso-session corp` to sign in."],
        launch_command: "aws sso login --sso-session corp",
        token_expires_at: null,
      },
    },
    deps: {
      os: "linux",
      arch: "x86_64",
      distro_id: "ubuntu",
      distro_like: "debian",
      distro_pretty: "Ubuntu 24.04 LTS",
      aws_cli: { installed: true, version: "2.27.40" },
      ssm_plugin: { installed: true, version: null },
    },
    // A region available only through discovery (not in the bundled list)
    // proves the picker really switched to the account's answer.
    regions: ["ap-northeast-1", "eu-north-1", "us-east-2"],
    instances: [
      instance({
        id: "i-0aaa111",
        host: "web-01",
        ip: "10.0.0.11",
        publicIp: "54.10.0.11",
        tags: [
          { key: "Name", value: "web-01" },
          { key: "Env", value: "prod" },
          { key: "Role", value: "frontend" },
        ],
      }),
      instance({
        id: "i-0bbb222",
        host: "db-01",
        ip: "10.0.0.22",
        tags: [
          { key: "Name", value: "db-01" },
          { key: "Env", value: "prod" },
        ],
      }),
      instance({
        id: "i-0ccc333",
        host: "staging-01",
        ip: "10.0.0.33",
        publicIp: "54.10.0.33",
        tags: [
          { key: "Name", value: "staging-01" },
          { key: "Env", value: "staging" },
        ],
      }),
    ],
  };
}

/** A scenario where no profile can authenticate: lands on the login page. */
export function signedOutScenario(): MockScenario {
  const scenario = readyScenario();
  scenario.profiles = [scenario.profiles[1]];
  scenario.checks = { "prod-sso": scenario.checks["prod-sso"] };
  scenario.instances = [];
  return scenario;
}

/** A fleet large enough to exercise pagination. */
export function bigFleet(count: number): unknown[] {
  return Array.from({ length: count }, (_, index) =>
    instance({
      id: `i-${String(index).padStart(6, "0")}`,
      host: `node-${String(index).padStart(3, "0")}`,
      ip: `10.0.${Math.floor(index / 250)}.${index % 250}`,
      tags: [{ key: "Name", value: `node-${String(index).padStart(3, "0")}` }],
    }),
  );
}

function instance({
  id,
  host,
  ip,
  publicIp = null,
  tags,
}: {
  id: string;
  host: string;
  ip: string;
  publicIp?: string | null;
  tags: { key: string; value: string | null }[];
}) {
  return {
    instance_id: id,
    computer_name: host,
    ip_address: ip,
    public_ip: publicIp,
    platform_type: "Linux",
    platform_name: "Amazon Linux",
    platform_version: "2023",
    ping_status: "Online",
    last_ping: "2025-01-01T00:00:00Z",
    agent_version: "3.3.0.0",
    iam_role: "ec2-ssm-role",
    resource_type: "EC2Instance",
    tags,
  };
}
