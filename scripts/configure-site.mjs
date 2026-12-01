#!/usr/bin/env node
// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Points a copy of Snowlog at a company's GitHub, sign-in Worker and default notes repository, and writes the
// matching CSP, in one step (docs/SELF_HOSTING.md). It edits public/js/config.js and public/index.html in place.
//
//   node scripts/configure-site.mjs --github https://acme.ghe.com --worker https://auth.acme.example \
//     --client-id Iv23… --repo acme-notes/alice-notes
//
// --github   github.com, a GitHub Enterprise Cloud address (https://NAME.ghe.com) or a GitHub Enterprise Server
//            address (https://HOST). --worker, --client-id and --repo are optional; --client-id "" turns
//            "Sign in with GitHub" off (personal tokens only). --dry-run prints what would change.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('..', import.meta.url);

// The three addresses of a GitHub (web, REST API, GraphQL) from its web address.
export function githubHost(address) {
  const u = new URL(address);
  if (u.protocol !== 'https:' || u.pathname !== '/' || u.search || u.hash || u.username) {
    throw new Error(`--github must be an https address with nothing after the host: ${address}`);
  }
  const host = u.hostname.toLowerCase();
  if (host === 'github.com' || host === 'www.github.com') {
    return { web: 'https://github.com', api: 'https://api.github.com', graphql: 'https://api.github.com/graphql' };
  }
  if (host.endsWith('.ghe.com')) {
    const name = host.slice(0, -'.ghe.com'.length);
    if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`Not a GitHub Enterprise Cloud address: ${address}`);
    return { web: `https://${host}`, api: `https://api.${host}`, graphql: `https://api.${host}/graphql` };
  }
  const origin = `https://${u.host.toLowerCase()}`;
  return { web: origin, api: `${origin}/api/v3`, graphql: `${origin}/api/graphql` };
}

const httpsOrigin = (address, what) => {
  const u = new URL(address);
  if (u.protocol !== 'https:') throw new Error(`${what} must be https: ${address}`);
  return u.origin;
};

const q = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

function replaceOnce(text, re, value, what) {
  if (!re.test(text)) throw new Error(`Could not find ${what} to change`);
  return text.replace(re, value);
}

// Returns the new config.js and index.html texts.
export function configure({ configJs, indexHtml }, { github, worker, clientId, repo }) {
  const host = githubHost(github);
  let js = replaceOnce(configJs, /github: \{\n\s*web: '[^']*',\n\s*api: '[^']*',\n\s*graphql: '[^']*',\n\s*\}/,
    `github: {\n    web: ${q(host.web)},\n    api: ${q(host.api)},\n    graphql: ${q(host.graphql)},\n  }`, 'the github block');
  if (worker !== undefined) {
    const w = worker === '' ? '' : httpsOrigin(worker, '--worker');
    js = replaceOnce(js, /authWorker: '[^']*'/, `authWorker: ${q(w)}`, 'authWorker');
  }
  if (clientId !== undefined) {
    if (clientId !== '' && !/^[A-Za-z0-9._-]{1,100}$/.test(clientId)) throw new Error(`Not a client ID: ${clientId}`);
    js = replaceOnce(js, /githubClientId: '[^']*'/, `githubClientId: ${q(clientId)}`, 'githubClientId');
  }
  if (repo !== undefined) {
    const m = String(repo).match(/^([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100})$/);
    if (!m || m[2] === '.' || m[2] === '..') throw new Error(`--repo must be owner/name: ${repo}`);
    js = replaceOnce(js, /notesRepo: \{ owner: '[^']*', repo: '[^']*'/, `notesRepo: { owner: ${q(m[1])}, repo: ${q(m[2])}`, 'notesRepo');
  }
  const workerNow = js.match(/authWorker: '([^']*)'/)[1];
  const connect = [...new Set([new URL(host.api).origin, new URL(host.graphql).origin, ...(workerNow ? [new URL(workerNow).origin] : [])])];
  const html = replaceOnce(indexHtml, /connect-src [^;"]*;/, `connect-src ${connect.join(' ')};`, 'connect-src in the CSP');
  return { configJs: js, indexHtml: html, connect };
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (['--github', '--worker', '--client-id', '--repo'].includes(a) && i + 1 < argv.length) {
      out[a.slice(2).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = argv[++i];
    } else throw new Error(`Unknown or incomplete option: ${a}`);
  }
  if (!out.github) throw new Error('--github is required');
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    const cfgUrl = new URL('public/js/config.js', root);
    const htmlUrl = new URL('public/index.html', root);
    const res = configure({ configJs: readFileSync(cfgUrl, 'utf8'), indexHtml: readFileSync(htmlUrl, 'utf8') }, opts);
    if (!opts.dryRun) {
      writeFileSync(cfgUrl, res.configJs);
      writeFileSync(htmlUrl, res.indexHtml);
    }
    console.log(`${opts.dryRun ? 'Would set' : 'Set'} GitHub to ${githubHost(opts.github).web}; the CSP connects to: ${res.connect.join(' ')}`);
    if (!opts.dryRun) console.log('Next: npm test, then publish public/ (docs/SELF_HOSTING.md).');
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
