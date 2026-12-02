// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setVersion } from '../scripts/set-version.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const files = {
  packageJson: read('package.json'),
  tauriConf: read('desktop/src-tauri/tauri.conf.json'),
  cargoToml: read('desktop/src-tauri/Cargo.toml'),
  cargoLock: read('desktop/src-tauri/Cargo.lock'),
  mcpJs: read('agent/mcp.js'),
  // The real changelog right after a release has nothing unreleased: one line is added, as work would.
  changelog: read('CHANGELOG.md').replace('## [Unreleased]\n', '## [Unreleased]\n\n### Added\n- Something new.\n'),
};

test('the version is set everywhere at once, and the changelog gets its section', () => {
  const out = setVersion(files, '9.8.7', '2027-01-02');
  assert.equal(JSON.parse(out.packageJson).version, '9.8.7');
  assert.equal(JSON.parse(out.tauriConf).version, '9.8.7');
  assert.match(out.cargoToml, /\[package\][^[]*\nversion = "9\.8\.7"/);
  assert.match(out.cargoLock, /\nname = "snowlog"\nversion = "9\.8\.7"\n/);
  assert.equal(out.cargoLock.replace('version = "9.8.7"', ''), files.cargoLock.replace(/(\nname = "snowlog"\n)version = "[^"]+"/, '$1'), 'only snowlog\'s line in Cargo.lock');
  assert.match(out.mcpJs, /const VERSION = '9\.8\.7';/);
  assert.match(out.changelog, /## \[Unreleased\]\n\n## \[9\.8\.7\] - 2027-01-02\n/);
  assert.equal(out.changelog.replace('## [Unreleased]\n\n', ''), files.changelog.replace('## [Unreleased]', '## [9.8.7] - 2027-01-02'));
  // The desktop app and the web report the same version.
  assert.equal(JSON.parse(files.packageJson).version, JSON.parse(files.tauriConf).version);
});

test('refused: a bad version or date, a version already in the changelog, nothing to release', () => {
  assert.throws(() => setVersion(files, 'v1.0', '2027-01-02'), /Not a version/);
  assert.throws(() => setVersion(files, '1.0.0', 'tomorrow'), /Not a date/);
  assert.throws(() => setVersion(files, '0.1.0', '2027-01-02'), /already has/);
  const empty = { ...files, changelog: '# Changelog\n\n## [Unreleased]\n\n## [0.1.0] - 2026-11-09\n- x\n' };
  assert.throws(() => setVersion(empty, '1.0.0', '2027-01-02'), /empty/);
});
