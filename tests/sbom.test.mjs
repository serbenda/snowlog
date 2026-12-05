// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cargoPackages, makeSbom } from '../scripts/make-sbom.mjs';

const lock = readFileSync(new URL('../desktop/src-tauri/Cargo.lock', import.meta.url), 'utf8');

test('cargoPackages: name, version, source and checksum of each crate', () => {
  const text = '[[package]]\nname = "a"\nversion = "1.0.0"\nsource = "registry+x"\nchecksum = "ab"\n\n[[package]]\nname = "own"\nversion = "2.0.0"\n';
  assert.deepEqual(cargoPackages(text), [
    { name: 'a', version: '1.0.0', source: 'registry+x', checksum: 'ab' },
    { name: 'own', version: '2.0.0', source: '', checksum: '' },
  ]);
});

test('SBOM: CycloneDX 1.6, every crate of the desktop app, unique references, the same every time', () => {
  const sbom = makeSbom();
  assert.equal(sbom.bomFormat, 'CycloneDX');
  assert.equal(sbom.specVersion, '1.6');
  assert.equal(sbom.metadata.component.version, JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
  const refs = sbom.components.map((c) => c['bom-ref']);
  assert.equal(new Set(refs).size, refs.length);
  const crates = cargoPackages(lock).filter((c) => c.source);
  for (const c of crates) assert.ok(refs.includes(`pkg:cargo/${c.name}@${c.version}`), c.name);
  for (const c of sbom.components.filter((x) => x.purl?.startsWith('pkg:cargo/'))) {
    assert.match(c.hashes?.[0]?.content || '', /^[0-9a-f]{64}$/, c.name);
  }
  // Build tools are marked as not shipped.
  assert.ok(sbom.components.filter((c) => c.purl?.startsWith('pkg:npm/')).every((c) => c.scope === 'excluded'));
  // Every reference in dependencies exists.
  const all = new Set([...refs, sbom.metadata.component['bom-ref'], 'bsketch-engine']);
  for (const d of sbom.dependencies) for (const r of [d.ref, ...d.dependsOn]) assert.ok(all.has(r), r);
  assert.deepEqual(makeSbom(), sbom);
});
