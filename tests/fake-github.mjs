// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Fake in-memory GitHub to test the vault without a network.
// It implements only the endpoints that js/github.js uses.

// exists: the repository is already there (the usual case). false starts with it MISSING — check() 404s until a
//   POST .../repos creates it (P30 first run); then it is an empty repository (no head), as GitHub leaves it.
// canCreate: false makes every create POST answer 403 (a token without the scope to create repositories).
// visibleRepos: the full_names GET /user/repos returns (to pick an existing one); null = just this repository when it
//   exists.
// privateRepo: whether GET of the repository reports it private (true by default). false lets a test prove a public
//   repository is refused before any vault operation (P30 privacy invariant).
// visibleRepos: full_name strings (reported private), or { full_name, private } objects to mix public and private.
export function createFakeGitHub({ owner = 'u', repo = 'notes', exists = true, canCreate = true, visibleRepos = null, privateRepo = true } = {}) {
  const commits = new Map(); // sha -> { parent, files: Map }
  const trees = new Map(); // sha -> Map
  let repoExists = exists;
  let isPrivate = privateRepo;
  let networkDown = false; // simulate a device with no connection (every request rejects, as fetch would)
  const created = []; // names created through POST .../repos
  const calls = { check: 0, read: 0, write: 0 }; // repo visibility checks, vault/index reads, and writes/pushes
  let head = null;
  let n = 0;
  let graphqlCalls = 0;
  const blobs = new Map();
  const sha = (p) => `${p}${(n += 1).toString(16).padStart(8, '0')}`;
  const base = `https://api.github.com/repos/${owner}/${repo}`;

  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  let clock = Date.UTC(2026, 10, 1);
  function commitFiles(files, parent, message = '') {
    const s = sha('c');
    commits.set(s, { parent, files, message, date: new Date(clock += 60000).toISOString() });
    return s;
  }

  async function fetchImpl(url, opts = {}) {
    if (networkDown) throw new TypeError('Failed to fetch'); // no connection: the browser sees a network error
    const u = new URL(url);
    const method = opts.method || 'GET';
    // Count what matters for the privacy-invariant tests: repo visibility checks, vault/index reads, and writes.
    if (u.href.startsWith(base)) {
      const p = u.pathname.slice(new URL(base).pathname.length);
      if (p === '' && method === 'GET') calls.check += 1;
      else if (method !== 'GET') calls.write += 1;
      else if (p.startsWith('/contents/') || p.startsWith('/git/ref') || p.startsWith('/commits') || p.startsWith('/git/commits')) calls.read += 1;
    } else if (u.href === 'https://api.github.com/graphql') calls.read += 1;
    if (u.href === 'https://api.github.com/user' && method === 'GET') return json(200, { login: owner });
    // Account-level endpoints (not scoped to one repository): list and create repositories (P30).
    if (u.pathname === '/user/repos' && method === 'GET') {
      const names = visibleRepos || (repoExists ? [`${owner}/${repo}`] : []);
      return json(200, names.map((e) => (typeof e === 'string' ? { full_name: e, private: true } : { full_name: e.full_name, private: !!e.private })));
    }
    if ((u.pathname === '/user/repos' || /^\/orgs\/[^/]+\/repos$/.test(u.pathname)) && method === 'POST') {
      if (!canCreate) return json(403, { message: 'Resource not accessible by personal access token' });
      const made = JSON.parse(opts.body);
      created.push(made.name);
      if (made.name === repo) repoExists = true; // creating THIS repo makes it exist (empty)
      return json(201, { full_name: `${u.pathname.startsWith('/orgs/') ? decodeURIComponent(u.pathname.split('/')[2]) : owner}/${made.name}`, private: !!made.private });
    }
    if (!u.href.startsWith(base) && u.href !== 'https://api.github.com/graphql') return json(404, { message: 'Not Found' });
    const path = decodeURIComponent(u.pathname.slice(new URL(base).pathname.length));
    const body = opts.body ? JSON.parse(opts.body) : null;

    if (!repoExists) return json(404, { message: 'Not Found' }); // the repository does not exist yet (first run)
    if (path === '' && method === 'GET') return json(200, { full_name: `${owner}/${repo}`, private: isPrivate });
    if (u.href === 'https://api.github.com/graphql' && method === 'POST') {
      graphqlCalls += 1;
      const data = {};
      for (const m of body.query.matchAll(/(f\d+): object\(expression: "([^"]+)"\)/g)) {
        const [sha, ...rest] = m[2].split(':');
        const file = commits.get(sha)?.files.get(rest.join(':'));
        data[m[1]] = file == null ? null : { text: file, isTruncated: false };
      }
      return json(200, { data: { repository: data } });
    }
    if (path === '/git/ref/heads/main') return head ? json(200, { object: { sha: head } }) : json(409, { message: 'Git Repository is empty.' });
    if (path.startsWith('/contents/') && method === 'GET') {
      const c = commits.get(u.searchParams.get('ref') || head);
      const name = path.slice('/contents/'.length);
      const file = c?.files.get(name);
      if (file == null) {
        // A folder: the files directly in it.
        const inDir = c ? [...c.files.keys()].filter((k) => k.startsWith(`${name}/`) && !k.slice(name.length + 1).includes('/')) : [];
        if (inDir.length) return json(200, inDir.map((k) => ({ name: k.slice(name.length + 1), path: k, type: 'file' })));
      }
      return file == null ? json(404, { message: 'Not Found' }) : new Response(file, { status: 200 });
    }
    if (path.startsWith('/contents/') && method === 'PUT') {
      const files = new Map(head ? commits.get(head).files : []);
      files.set(path.slice('/contents/'.length), decodeURIComponent(escape(atob(body.content))));
      head = commitFiles(files, head, body.message);
      return json(201, { commit: { sha: head } });
    }
    if (path === '/commits' && method === 'GET' && !u.searchParams.get('path')) {
      const out = [];
      for (let s = u.searchParams.get('sha') || head; s && out.length < Number(u.searchParams.get('per_page') || 30); s = commits.get(s).parent) {
        const c = commits.get(s);
        out.push({ sha: s, parents: c.parent ? [{ sha: c.parent }] : [], commit: { message: c.message, committer: { date: c.date } } });
      }
      return json(200, out);
    }
    if (path.startsWith('/commits/') && method === 'GET') {
      const c = commits.get(path.slice('/commits/'.length));
      if (!c) return json(404, { message: 'Not Found' });
      const before = c.parent ? commits.get(c.parent).files : new Map();
      const names = new Set([...before.keys(), ...c.files.keys()]);
      const files = [...names].filter((n) => before.get(n) !== c.files.get(n)).map((filename) => ({ filename }));
      return json(200, { sha: path.slice('/commits/'.length), files });
    }
    if (path === '/commits' && method === 'GET') {
      const file = u.searchParams.get('path');
      const out = [];
      for (let s = u.searchParams.get('sha') || head; s; s = commits.get(s).parent) {
        const c = commits.get(s);
        const before = c.parent ? commits.get(c.parent).files.get(file) : undefined;
        if (c.files.get(file) !== before) out.push({ sha: s, commit: { committer: { date: c.date } } });
      }
      const per = Number(u.searchParams.get('per_page') || 30);
      const page = Number(u.searchParams.get('page') || 1);
      return json(200, out.slice((page - 1) * per, page * per));
    }
    if (path.startsWith('/git/commits/') && method === 'GET') {
      const s = path.slice('/git/commits/'.length);
      if (!commits.has(s)) return json(404, { message: 'Not Found' });
      const t = sha('t');
      trees.set(t, commits.get(s).files);
      return json(200, { sha: s, tree: { sha: t } });
    }
    if (path === '/git/trees' && method === 'POST') {
      const files = new Map(trees.get(body.base_tree));
      for (const e of body.tree) {
        if (e.sha === null) files.delete(e.path);
        else if (e.sha) files.set(e.path, blobs.get(e.sha));
        else files.set(e.path, e.content);
      }
      const t = sha('t');
      trees.set(t, files);
      return json(201, { sha: t });
    }
    if (path === '/git/blobs' && method === 'POST') {
      const b = sha('b');
      blobs.set(b, body.content);
      return json(201, { sha: b });
    }
    if (path === '/git/commits' && method === 'POST') {
      return json(201, { sha: commitFiles(trees.get(body.tree), body.parents[0], body.message) });
    }
    if (path === '/git/refs/heads/main' && method === 'PATCH') {
      if (commits.get(body.sha).parent !== head) return json(422, { message: 'Update is not a fast forward' });
      head = body.sha;
      return json(200, { object: { sha: head } });
    }
    return json(404, { message: `Not implemented: ${method} ${path}` });
  }

  return {
    fetch: fetchImpl,
    files: () => new Map(head ? commits.get(head).files : []),
    commitCount: () => commits.size,
    // The repository names created through POST .../repos, and whether the configured one now exists (P30).
    createdRepos: () => [...created],
    repoExists: () => repoExists,
    // P30 privacy-invariant controls: flip visibility, cut the network, and count checks/reads/writes.
    setPrivate: (v) => { isPrivate = !!v; },
    setNetworkDown: (v) => { networkDown = !!v; },
    calls: () => ({ ...calls }),
    resetCalls: () => { calls.check = 0; calls.read = 0; calls.write = 0; },
    graphqlCalls: () => graphqlCalls,
    // Simulates another device writing a file.
    externalWrite(path, content) {
      const files = new Map(commits.get(head).files);
      files.set(path, content);
      head = commitFiles(files, head);
    },
    // Starts the repository with these files (path → content), as one commit.
    seed(entries) {
      head = commitFiles(new Map(Object.entries(entries)), head);
    },
    // Simulates someone deleting a file in the repository.
    externalDelete(path) {
      const files = new Map(commits.get(head).files);
      files.delete(path);
      head = commitFiles(files, head);
    },
  };
}
