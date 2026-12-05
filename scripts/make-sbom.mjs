#!/usr/bin/env node
// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// The software bill of materials (SBOM) of a release, in CycloneDX 1.6 JSON: what each part of Snowlog is made of.
// - The web app and the portable files: Snowlog's own code and the drawing engine copied from bsketch (same author);
//   no third-party code runs in the browser.
// - The desktop app: every Rust crate in desktop/src-tauri/Cargo.lock (all platforms), with its crates.io checksum.
// - Build tools only (not shipped): the Tauri CLI from desktop/package-lock.json.
// The same commit always gives the same file (no dates or random serial numbers), so it can be attested and compared.
//
// Usage: node scripts/make-sbom.mjs [output]   (default dist/snowlog-sbom.cdx.json)

import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const LICENSE = { license: { name: 'All rights reserved (see LICENSE): no use without the owner\'s written permission' } };
const AUTHOR = 'Sergio Santiago Bendaña Quesada';

// Cargo.lock → [{ name, version, source, checksum }]
export function cargoPackages(text) {
  const out = [];
  for (const block of text.split(/^\[\[package\]\]$/m).slice(1)) {
    const lines = block.split('\n');
    const field = (k) => {
      const line = lines.find((l) => l.startsWith(`${k} = "`) && l.endsWith('"'));
      return line ? line.slice(k.length + 4, -1) : '';
    };
    out.push({ name: field('name'), version: field('version'), source: field('source'), checksum: field('checksum') });
  }
  return out;
}

const b64ToHex = (b64) => Buffer.from(b64, 'base64').toString('hex');

export function makeSbom() {
  const version = JSON.parse(read('package.json')).version;
  const commitOf = (file) => (/commit ([0-9a-f]{7,40})/.exec(read(file)) || [])[1] || 'unknown';
  const sketchFiles = readdirSync(join(ROOT, 'public/js')).filter((f) => f.startsWith('sketch-')).sort();
  const crates = cargoPackages(read('desktop/src-tauri/Cargo.lock'));
  const own = crates.filter((c) => !c.source);
  const thirdParty = crates.filter((c) => c.source);
  const npm = Object.entries(JSON.parse(read('desktop/package-lock.json')).packages || {}).filter(([k]) => k);

  const components = [
    {
      type: 'application', 'bom-ref': 'snowlog-web', name: 'snowlog-web', version, author: AUTHOR, licenses: [LICENSE],
      description: 'The web app (public/), the same code in the portable files. No third-party code.',
      components: [{
        type: 'library', 'bom-ref': 'bsketch-engine', name: 'bsketch drawing engine', version: commitOf(`public/js/${sketchFiles[0]}`),
        author: AUTHOR, licenses: [LICENSE], description: `Copied from serbenda/bsketch: ${sketchFiles.join(', ')}`,
        externalReferences: [{ type: 'vcs', url: 'https://github.com/serbenda/bsketch' }],
      }],
    },
    {
      type: 'application', 'bom-ref': 'snowlog-desktop', name: 'snowlog-desktop', version, author: AUTHOR, licenses: [LICENSE],
      description: 'The desktop app (Tauri): the web app inside the system\'s web view. Its Rust crates follow.',
    },
    ...thirdParty.map((c) => ({
      type: 'library', 'bom-ref': `pkg:cargo/${c.name}@${c.version}`, name: c.name, version: c.version,
      purl: `pkg:cargo/${c.name}@${c.version}`,
      ...(c.checksum ? { hashes: [{ alg: 'SHA-256', content: c.checksum }] } : {}),
      properties: [{ name: 'snowlog:part', value: 'desktop' }, { name: 'snowlog:source', value: c.source }],
    })),
    ...npm.map(([path, p]) => {
      const name = path.replace(/^.*node_modules\//, '');
      // A scoped package's leading @ is written %40 in a purl (pkg:npm/%40tauri-apps/cli@…).
      const purl = `pkg:npm/${name.startsWith('@') ? `%40${name.slice(1)}` : name}@${p.version}`;
      const [alg, b64] = String(p.integrity || '').split('-');
      return {
        type: 'application', 'bom-ref': purl, name, version: p.version, purl, scope: 'excluded',
        ...(p.license ? { licenses: [{ expression: p.license }] } : {}),
        ...(alg === 'sha512' ? { hashes: [{ alg: 'SHA-512', content: b64ToHex(b64) }] } : {}),
        properties: [{ name: 'snowlog:part', value: 'build tool, not shipped' }],
      };
    }),
  ];
  return {
    bomFormat: 'CycloneDX',
    specVersion: '1.6',
    version: 1,
    metadata: {
      component: {
        type: 'application', 'bom-ref': 'snowlog', name: 'Snowlog', version, author: AUTHOR, licenses: [LICENSE],
        externalReferences: [{ type: 'website', url: 'https://snowlog.bendi.dev/' }, { type: 'vcs', url: 'https://github.com/serbenda/snowlog' }],
      },
      properties: [{ name: 'snowlog:desktop-crates', value: own.map((c) => `${c.name}@${c.version}`).join(', ') }],
    },
    components,
    dependencies: [
      { ref: 'snowlog', dependsOn: ['snowlog-web', 'snowlog-desktop'] },
      { ref: 'snowlog-web', dependsOn: ['bsketch-engine'] },
      { ref: 'snowlog-desktop', dependsOn: ['snowlog-web', ...thirdParty.map((c) => `pkg:cargo/${c.name}@${c.version}`)] },
    ],
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = resolve(process.argv[2] || join(ROOT, 'dist', 'snowlog-sbom.cdx.json'));
  mkdirSync(dirname(out), { recursive: true });
  const sbom = makeSbom();
  writeFileSync(out, `${JSON.stringify(sbom, null, 2)}\n`);
  console.log(`${out}: ${sbom.components.length} components`);
}
