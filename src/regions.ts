import type { MsgKey } from "./locales/en";

/** Regions offered before the account's own list arrives, and instead of it
 *  when region discovery is refused. The live list comes from `list_regions`. */
export const FALLBACK_REGIONS = [
  "ap-northeast-1",
  "ap-southeast-1",
  "ap-southeast-3",
  "eu-central-1",
  "eu-west-1",
  "us-east-1",
  "us-west-2",
];

/** AWS location names, keyed by region code.
 *
 *  The picker renders `code · name`, so the code stays visible and the name
 *  gives it meaning. A region AWS adds later has no entry here and renders as
 *  the bare code: the list is not capped by this table, only the label is. */
const REGION_NAME_KEYS: Record<string, MsgKey> = {
  "af-south-1": "region.name.af-south-1",
  "ap-east-1": "region.name.ap-east-1",
  "ap-east-2": "region.name.ap-east-2",
  "ap-northeast-1": "region.name.ap-northeast-1",
  "ap-northeast-2": "region.name.ap-northeast-2",
  "ap-northeast-3": "region.name.ap-northeast-3",
  "ap-south-1": "region.name.ap-south-1",
  "ap-south-2": "region.name.ap-south-2",
  "ap-southeast-1": "region.name.ap-southeast-1",
  "ap-southeast-2": "region.name.ap-southeast-2",
  "ap-southeast-3": "region.name.ap-southeast-3",
  "ap-southeast-4": "region.name.ap-southeast-4",
  "ap-southeast-5": "region.name.ap-southeast-5",
  "ap-southeast-6": "region.name.ap-southeast-6",
  "ap-southeast-7": "region.name.ap-southeast-7",
  "ca-central-1": "region.name.ca-central-1",
  "ca-west-1": "region.name.ca-west-1",
  "cn-north-1": "region.name.cn-north-1",
  "cn-northwest-1": "region.name.cn-northwest-1",
  "eu-central-1": "region.name.eu-central-1",
  "eu-central-2": "region.name.eu-central-2",
  "eu-north-1": "region.name.eu-north-1",
  "eu-south-1": "region.name.eu-south-1",
  "eu-south-2": "region.name.eu-south-2",
  "eu-west-1": "region.name.eu-west-1",
  "eu-west-2": "region.name.eu-west-2",
  "eu-west-3": "region.name.eu-west-3",
  "il-central-1": "region.name.il-central-1",
  "me-central-1": "region.name.me-central-1",
  "me-south-1": "region.name.me-south-1",
  "mx-central-1": "region.name.mx-central-1",
  "sa-east-1": "region.name.sa-east-1",
  "us-east-1": "region.name.us-east-1",
  "us-east-2": "region.name.us-east-2",
  "us-gov-east-1": "region.name.us-gov-east-1",
  "us-gov-west-1": "region.name.us-gov-west-1",
  "us-west-1": "region.name.us-west-1",
  "us-west-2": "region.name.us-west-2",
};

/** `us-east-1 · US East (N. Virginia)`, or the bare code for an unknown one. */
export function regionLabel(code: string, t: (key: MsgKey) => string): string {
  const key = REGION_NAME_KEYS[code];
  return key ? `${code} · ${t(key)}` : code;
}
