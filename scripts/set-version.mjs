#!/usr/bin/env node
// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Sets the version everywhere it is written, in one step, before a release (docs/RELEASING.md):
// package.json, the desktop app (tauri.conf.json, Cargo.toml, Cargo.lock), the MCP server (agent/mcp.js) and
// CHANGELOG.md, whose [Unreleased]
// section becomes [VERSION] - DATE (a new empty [Unreleased] stays on top).
//
//   node scripts/set-version.mjs 1.0.0 [--date 2026-12-15]
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const VERSION_RE = /^\d+\.\d+\.\d+$/;

export function setVersion(files, version, date) {
  if (!VERSION_RE.test(version)) throw new Error(`Not a version: ${version}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Not a date: ${date}`);
  const once = (text, re, value, what) => {
    if (!re.test(text)) throw new Error(`Could not find ${what}`);
    return text.replace(re, value);
  };
  const out = {};
  out.packageJson = once(files.packageJson, /("version":\s*")[^"]+(")/, `$1${version}$2`, 'the version in package.json');
  out.tauriConf = once(files.tauriConf, /("version":\s*")[^"]+(")/, `$1${version}$2`, 'the version in tauri.conf.json');
  out.cargoToml = once(files.cargoToml, /(\[package\][^[]*?\nversion = ")[^"]+(")/, `$1${version}$2`, 'the [package] version in Cargo.toml');
  out.mcpJs = once(files.mcpJs, /(const VERSION = ')[^']+(';)/, `$1${version}$2`, 'the MCP server\'s version');
  out.cargoLock = once(files.cargoLock, /(\nname = "snowlog"\nversion = ")[^"]+(")/, `$1${version}$2`, 'snowlog in Cargo.lock');
  // Compared as text, line by line (no pattern built from the version).
  const heading = `## [${version}]`;
  if (files.changelog.split('\n').some((l) => l === heading || l.startsWith(`${heading} `))) throw new Error(`CHANGELOG.md already has [${version}]`);
  const m = files.changelog.match(/^## \[Unreleased\]\n([\s\S]*?)(?=^## \[|$(?![\s\S]))/m);
  if (!m) throw new Error('CHANGELOG.md has no [Unreleased] section');
  if (!m[1].trim()) throw new Error('The [Unreleased] section of CHANGELOG.md is empty: nothing to release');
  out.changelog = files.changelog.replace(m[0], `## [Unreleased]\n\n## [${version}] - ${date}\n${m[1]}`);
  return out;
}

const PATHS = {
  packageJson: 'package.json',
  tauriConf: 'desktop/src-tauri/tauri.conf.json',
  cargoToml: 'desktop/src-tauri/Cargo.toml',
  cargoLock: 'desktop/src-tauri/Cargo.lock',
  mcpJs: 'agent/mcp.js',
  changelog: 'CHANGELOG.md',
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const args = process.argv.slice(2);
    const version = args.find((a) => VERSION_RE.test(a));
    const di = args.indexOf('--date');
    const date = di >= 0 ? args[di + 1] : new Date().toISOString().slice(0, 10);
    if (!version) throw new Error('Usage: node scripts/set-version.mjs <version> [--date YYYY-MM-DD]');
    const root = new URL('..', import.meta.url);
    const files = Object.fromEntries(Object.entries(PATHS).map(([k, p]) => [k, readFileSync(new URL(p, root), 'utf8')]));
    const out = setVersion(files, version, date);
    for (const [k, p] of Object.entries(PATHS)) writeFileSync(new URL(p, root), out[k]);
    console.log(`Snowlog ${version} (${date}) in ${Object.values(PATHS).join(', ')}.`);
    console.log('Next: npm test, commit, PR to main; after the merge, the owner runs the release (docs/RELEASING.md).');
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
