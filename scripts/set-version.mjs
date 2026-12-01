#!/usr/bin/env node
/**
 * Writes one version into every manifest that declares it.
 *
 * The release tag is the single source of truth: CI calls this with the tag
 * (`v1.2.3`), and it stamps `package.json`, `tauri.conf.json`, `Cargo.toml`
 * and the matching `Cargo.lock` entry, so the three can never drift.
 *
 * Usage: node scripts/set-version.mjs v1.2.3
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const raw = process.argv[2];
if (!raw) {
  console.error("usage: node scripts/set-version.mjs <version>");
  process.exit(1);
}

// Accept `v1.2.3` or `1.2.3`, and anything semver-ish after the prefix.
const version = raw.replace(/^v/, "").trim();
if (!/^\d+\.\d+\.\d+([-+][0-9A-Za-z.-]+)?$/.test(version)) {
  console.error(`not a semver version: ${raw}`);
  process.exit(1);
}

const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const writeJson = (path, value) =>
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);

// package.json
{
  const path = join(root, "package.json");
  const pkg = json(path);
  pkg.version = version;
  writeJson(path, pkg);
}

// src-tauri/tauri.conf.json
{
  const path = join(root, "src-tauri/tauri.conf.json");
  const conf = json(path);
  conf.version = version;
  writeJson(path, conf);
}

// src-tauri/Cargo.toml — only the [package] version, not a dependency's.
{
  const path = join(root, "src-tauri/Cargo.toml");
  const text = readFileSync(path, "utf8");
  const re = /(\[package\][\s\S]*?^version\s*=\s*)"[^"]*"/m;
  // Test the pattern rather than the output: stamping a version that is
  // already current is a no-op, and comparing strings would mistake that
  // for a failed match.
  if (!re.test(text)) {
    console.error("could not find the [package] version in Cargo.toml");
    process.exit(1);
  }
  writeFileSync(path, text.replace(re, `$1"${version}"`));
}

// src-tauri/Cargo.lock — keep the lock entry in step so `--locked` builds
// still succeed after stamping.
{
  const path = join(root, "src-tauri/Cargo.lock");
  const text = readFileSync(path, "utf8");
  const re =
    /(\[\[package\]\]\r?\nname = "ssm-manager"\r?\nversion = )"[^"]*"/;
  if (!re.test(text)) {
    console.error('could not find the "ssm-manager" entry in Cargo.lock');
    process.exit(1);
  }
  writeFileSync(path, text.replace(re, `$1"${version}"`));
}

console.log(`stamped version ${version} into package.json, tauri.conf.json, Cargo.toml, Cargo.lock`);
