#!/usr/bin/env node
// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Builds the portable version: a single HTML file with everything inside (code, styles and icon)
// that opens with a double click, with nothing to install and no connection. Its notes are stored in
// a folder on the computer or in the browser. The CSP forbids any network connection.
// With --github it builds the variant for computers where nothing can be installed but GitHub is reachable: the
// same single file, which can also open the encrypted vault on GitHub with a personal token. Its CSP allows only
// the configured GitHub API (config.js → github), nothing else.
//
// Usage: node scripts/build-portable.mjs [--github] [output]
//        (default dist/snowlog-portable.html, or dist/snowlog-portable-github.html with --github)

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../public/js/config.js';
import { policyOf } from '../public/js/policy.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PUB = join(ROOT, 'public');
const args = process.argv.slice(2);
const GITHUB = args.includes('--github');
const NAME = GITHUB ? 'snowlog-portable-github.html' : 'snowlog-portable.html';
const OUT = resolve(args.find((a) => a !== '--github') || join(ROOT, 'dist', NAME));
// Only GitHub's API, when the variant talks to GitHub.
const CONNECT = GITHUB ? [...new Set([new URL(CONFIG.github.api).origin, new URL(CONFIG.github.graphql).origin])].join(' ') : "'none'";
const read = (p) => readFileSync(join(PUB, p), 'utf8');

// The company's rules can leave the portable files out (policy.portable), or the one without GitHub (it only keeps
// notes on the computer, policy.localFolders). Nothing is built then, and it says so.
const POLICY = policyOf(CONFIG);
if (!POLICY.portable || (!GITHUB && !POLICY.localFolders)) {
  console.log(`${NAME}: not built (config.js → policy: ${POLICY.portable ? 'localFolders' : 'portable'} is false).`);
  process.exit(0);
}

// --- Bundle the ES modules into a single classic script (file:// does not allow modules) ---
const IMPORT_RE = /^import\s+(?:\*\s+as\s+(\w+)|\{([^}]*)\})\s+from\s+'\.\/([\w-]+)\.js';\s*$/gm;
const modules = new Map();

function load(name) {
  if (modules.has(name)) return;
  modules.set(name, null); // "in progress" mark to detect cycles
  let src = read(`js/${name}.js`);
  const deps = [];
  src = src.replace(IMPORT_RE, (_, star, named, dep) => {
    deps.push(dep);
    if (star) return `const ${star} = __m[${JSON.stringify(dep)}];`;
    const parts = named.split(',').map((x) => x.trim()).filter(Boolean)
      .map((x) => x.replace(/\s+as\s+/, ': '));
    return `const { ${parts.join(', ')} } = __m[${JSON.stringify(dep)}];`;
  });
  if (/^\s*import\s/m.test(src)) throw new Error(`${name}.js: import not supported by the bundler`);
  const exported = [];
  src = src.replace(/^export\s+(async\s+function\*?|function\*?|class|const|let)\s+([\w$]+)/gm, (_, kind, id) => {
    exported.push(id);
    return `${kind} ${id}`;
  });
  if (/^export\s/m.test(src)) throw new Error(`${name}.js: export not supported by the bundler`);
  for (const d of deps) {
    if (modules.has(d) && modules.get(d) === null) throw new Error(`Circular dependency: ${name} → ${d}`);
    load(d);
  }
  modules.set(name, `__m[${JSON.stringify(name)}] = (() => {\n${src}\nreturn { ${exported.join(', ')} };\n})();`);
  order.push(name);
}
const order = [];
load('app');

const icon = read('icon.svg');
const iconUri = `data:image/svg+xml;base64,${Buffer.from(icon).toString('base64')}`;

let js = order.map((n) => modules.get(n)).join('\n\n');
// Portable configuration: no network, or (--github) only GitHub with a personal token.
js = js.replace('__m["config"] = (() => {', '__m["config"] = (() => {\n// (portable version)')
  .replace(/(\nreturn \{ CONFIG \};\n\}\)\(\);)/, `\nCONFIG.mode = 'portable';${GITHUB ? '\nCONFIG.portableGithub = true;' : ''}$1`);
js = js.replaceAll("src: 'icon.svg'", `src: ${JSON.stringify(iconUri)}`);
const script = `(() => {\n'use strict';\nconst __m = {};\n${js}\n})();`;

// Without the handwriting font: the portable build allows no fonts (no font-src or data:); the system cursive is used.
const css = `${read('css/app.css')}\n${read('css/sketch.css').replace(/@font-face\s*\{[^}]*\}\s*/g, '')}`;
const sha = (s) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;
const csp = [
  "default-src 'none'",
  `script-src ${sha(script)}`,
  `style-src ${sha(css)}`,
  'img-src data: blob:',
  `connect-src ${CONNECT}`,
  "base-uri 'none'",
  "form-action 'none'",
  "require-trusted-types-for 'script'",
  'trusted-types snowlog',
].join('; ');

let html = read('index.html');
const swap = (re, value) => {
  if (!re.test(html)) throw new Error(`${re} not found in index.html`);
  html = html.replace(re, value);
};
swap(/<meta http-equiv="Content-Security-Policy" content="[^"]*">/, `<meta http-equiv="Content-Security-Policy" content="${csp}">`);
swap(/<link rel="icon" href="icon\.svg"[^>]*>/, `<link rel="icon" href="${iconUri}" type="image/svg+xml">`);
swap(/\n<link rel="manifest" href="manifest\.webmanifest">/, ''); // no service worker or installation
swap(/\n<link rel="stylesheet" href="css\/sketch\.css">/, ''); // goes together with app.css
swap(/<link rel="stylesheet" href="css\/app\.css">/, () => `<style>${css}</style>`);
swap(/<script type="module" src="js\/app\.js"><\/script>\n?/, '');
swap(/<title>Snowlog<\/title>/, GITHUB ? '<title>Snowlog portable (GitHub)</title>' : '<title>Snowlog portable</title>');
html = html.replace('</body>', () => `<script>${script}</script>\n</body>`);

const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version || '0.0.0';
const what = GITHUB ? 'No installation; it connects only to the GitHub API.' : 'No installation and no connection.';
const stamp = `<!-- Snowlog portable ${version} · ${new Date().toISOString().slice(0, 10)} · open it with a double click. ${what} -->\n`;
html = html.replace('<!doctype html>\n', () => `<!doctype html>\n${stamp}`);

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, html);
console.log(`${OUT} (${(html.length / 1024).toFixed(0)} KB, ${order.length} modules)`);
