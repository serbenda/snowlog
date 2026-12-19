// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Minimal client of the GitHub REST API for a single repository.
// Every save is ONE atomic commit (Git Data API), with several files if needed.

const GITHUB_COM = { api: 'https://api.github.com', graphql: 'https://api.github.com/graphql' };

// A request that never answers must not leave the UI "Connecting…"/busy for ever. Each call is aborted after a
// bound (mirrors the service worker's AbortController); writes that can be large (commits, blobs) get a longer one.
// On abort the caller gets a 'timeout' error it can retry.
const REQUEST_TIMEOUT = 20000;
const WRITE_TIMEOUT = 60000;

export class GitHubError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export class GitHubRepo {
  // getToken: async function that returns the current token.
  // onUnauthorized: async function that tries to refresh the token; returns true if it succeeds.
  // host: { api, graphql } of GitHub Enterprise; github.com by default.
  constructor({ owner, repo, branch }, getToken, onUnauthorized, host = GITHUB_COM) {
    this.api = String(host.api || GITHUB_COM.api).replace(/\/+$/, '');
    this.graphqlUrl = host.graphql || GITHUB_COM.graphql;
    this.owner = owner;
    this.repo = repo;
    this.branch = branch;
    this.getToken = getToken;
    this.onUnauthorized = onUnauthorized;
    this.head = null; // sha of the last known commit
  }

  get base() {
    return `${this.api}/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}`;
  }

  // repoScoped true (the default) addresses this repository (`…/repos/owner/repo{path}`); false addresses the API
  // root (`…{path}`), for account-level calls that are not about one repository yet (listing/creating repositories
  // at sign-in). Same token, same bounded timeout and 401-refresh as every other call.
  async request(method, path, { body, accept = 'application/vnd.github+json', retry = true, graphql = false, timeout = REQUEST_TIMEOUT, repoScoped = true } = {}) {
    const token = await this.getToken();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    // A link that sends the headers then stalls the body would hang here forever, so the timeout has to cover the
    // body too, not just the fetch: the timer is kept armed until the body is read, and an abort at any point —
    // the fetch OR decoding the body — becomes the retryable 'timeout'/TimeoutError. Anything else (a real network
    // error) stays a TypeError, which the app already treats as offline.
    try {
      const res = await fetch(graphql ? this.graphqlUrl : `${repoScoped ? this.base : this.api}${path}`, {
        method,
        cache: 'no-store',
        signal: controller.signal,
        headers: {
          Accept: accept,
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.status === 401 && retry && this.onUnauthorized && (await this.onUnauthorized())) {
        // The re-request runs with its own timeout; disarm ours so it can't abort the new attempt.
        clearTimeout(timer);
        // repoScoped MUST be forwarded: an account-level call (createRepo/listRepos, repoScoped:false) retried after
        // a token refresh would otherwise default back to the repo path (…/repos/owner/repo/user/repos → 404).
        return this.request(method, path, { body, accept, retry: false, graphql, timeout, repoScoped });
      }
      if (!res.ok) {
        let msg = res.statusText;
        try {
          msg = (await res.json()).message || msg;
        } catch (e) {
          // A stalled error body aborted by our timer is a timeout, not a real 503/4xx: rethrow so the outer catch
          // turns it into the retryable TimeoutError instead of a GitHubError. Any other decode error (no body,
          // malformed JSON) just leaves the status message.
          if (controller.signal.aborted) throw e;
        }
        throw new GitHubError(res.status, msg);
      }
      if (accept.includes('raw')) return await res.text();
      if (res.status === 204) return null;
      return await res.json();
    } catch (e) {
      // A GitHubError is a real HTTP status, not a timeout; pass it through. An abort (fetch or body decode) is the
      // retryable timeout.
      if (controller.signal.aborted && !(e instanceof GitHubError)) {
        throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
      }
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  // Checks that the token can see the repository. Returns the repository data.
  async check() {
    return this.request('GET', '');
  }

  // Creates this repository (first run, when it does not exist yet). PRIVATE, and NOT auto-initialised: GitHub's
  // auto_init writes a plaintext README/LICENSE, and nothing in plaintext may ever reach the notes repository
  // (AGENTS.md) — the vault's first commit (Vault.create → createFirstFile) is the only initialiser. `org` names an
  // organization to create it under; null creates it under the authenticated user. A token without the scope to
  // create repositories gets 403, which the caller surfaces (it does not retry).
  async createRepo(name, { org = null } = {}) {
    const path = org ? `/orgs/${encodeURIComponent(org)}/repos` : '/user/repos';
    return this.request('POST', path, { repoScoped: false, timeout: WRITE_TIMEOUT, body: { name, private: true, auto_init: false } });
  }

  // The repositories the token can see (to pick an existing one at sign-in), newest first: [{ full_name, private }].
  // A fine-grained token returns only the repositories it is scoped to; a classic one, everything it can reach.
  async listRepos() {
    const list = await this.request('GET', '/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member', { repoScoped: false });
    // `private` is kept STRICTLY: only an exact boolean true is private. A missing, null or non-boolean value (e.g.
    // the string "false") must never read as private — the picker and the vault guard fail closed on it.
    return Array.isArray(list) ? list.map((r) => ({ full_name: r.full_name, private: r.private === true })).filter((r) => typeof r.full_name === 'string') : [];
  }

  // sha of the branch's last commit, or null if the repository is empty.
  async fetchHead() {
    try {
      const ref = await this.request('GET', `/git/ref/heads/${encodeURIComponent(this.branch)}`);
      this.head = ref.object.sha;
    } catch (e) {
      if (e.status === 404 || e.status === 409) this.head = null;
      else throw e;
    }
    return this.head;
  }

  // Reads a text file at the current commit (or at `ref`). Returns null if it does not exist.
  async readText(path, ref) {
    if (!ref && !this.head) await this.fetchHead();
    const at = ref || this.head;
    if (!at) return null;
    try {
      return await this.request('GET', `/contents/${encodePath(path)}?ref=${encodeURIComponent(at)}`, {
        accept: 'application/vnd.github.raw+json',
      });
    } catch (e) {
      if (e.status === 404) return null;
      throw e;
    }
  }

  // The paths of the files directly in a folder ([] if there is none).
  async list(dir, ref) {
    if (!ref && !this.head) await this.fetchHead();
    const at = ref || this.head;
    if (!at) return [];
    try {
      const res = await this.request('GET', `/contents/${encodePath(dir)}?ref=${encodeURIComponent(at)}`);
      return Array.isArray(res) ? res.filter((e) => e.type === 'file').map((e) => e.path) : [];
    } catch (e) {
      if (e.status === 404) return [];
      throw e;
    }
  }

  // The GitHub login the token belongs to (null if GitHub doesn't say).
  async whoami() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
    try {
      const token = await this.getToken();
      const res = await fetch(`${this.api}/user`, { cache: 'no-store', signal: controller.signal, headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' } });
      if (!res.ok) return null;
      const login = (await res.json())?.login;
      return typeof login === 'string' && /^[A-Za-z0-9-]{1,39}$/.test(login) ? login : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // Reads many text files at once (GraphQL, up to 100 per request).
  // Returns Map(path → text | null). If GraphQL is not available, it throws and the caller reads one by one.
  async readMany(paths, ref) {
    if (!ref && !this.head) await this.fetchHead();
    const at = ref || this.head;
    const out = new Map();
    if (!at) return out;
    for (let i = 0; i < paths.length; i += 100) {
      const chunk = paths.slice(i, i + 100);
      const fields = chunk.map((p, j) => `f${j}: object(expression: ${JSON.stringify(`${at}:${p}`)}) { ... on Blob { text isTruncated } }`).join('\n');
      const query = `query($o: String!, $r: String!) { repository(owner: $o, name: $r) {\n${fields}\n} }`;
      const res = await this.request('POST', '', { body: { query, variables: { o: this.owner, r: this.repo } }, graphql: true });
      if (res.errors?.length && !res.data) throw new GitHubError(400, res.errors[0].message);
      chunk.forEach((p, j) => {
        const blob = res.data?.repository?.[`f${j}`];
        out.set(p, blob && !blob.isTruncated && typeof blob.text === 'string' ? blob.text : null);
      });
    }
    return out;
  }

  // Commits that changed a file, newest first: [{ sha, date }].
  async history(path, { perPage = 50, page = 1 } = {}) {
    if (!this.head) await this.fetchHead();
    if (!this.head) return [];
    const list = await this.request('GET', `/commits?path=${encodeURIComponent(path)}&sha=${encodeURIComponent(this.head)}&per_page=${perPage}&page=${page}`);
    return list.map((c) => ({ sha: c.sha, date: c.commit?.committer?.date || c.commit?.author?.date || '' }));
  }

  // The branch's last commits, newest first: [{ sha, parent, date, message }].
  async commits({ perPage = 100 } = {}) {
    if (!this.head) await this.fetchHead();
    if (!this.head) return [];
    const list = await this.request('GET', `/commits?sha=${encodeURIComponent(this.head)}&per_page=${perPage}`);
    return list.map((c) => ({ sha: c.sha, parent: c.parents?.[0]?.sha || null, date: c.commit?.committer?.date || c.commit?.author?.date || '', message: c.commit?.message || '' }));
  }

  // The paths a commit changed.
  async commitFiles(sha) {
    const c = await this.request('GET', `/commits/${encodeURIComponent(sha)}`);
    return (c.files || []).map((f) => f.filename);
  }

  // First commit of an empty repository.
  async createFirstFile(path, text, message) {
    const res = await this.request('PUT', `/contents/${encodePath(path)}`, {
      body: { message, content: btoa(unescape(encodeURIComponent(text))), branch: this.branch },
    });
    this.head = res.commit.sha;
  }

  // changes: [{ path, content }] to create or change, [{ path, delete: true }] to delete.
  // Throws GitHubError(409) if someone wrote first (not a fast-forward).
  // blobs: true uploads each file separately first (for very large commits, such as rotating the key).
  async commit(changes, message, { blobs = false } = {}) {
    if (!this.head) await this.fetchHead();
    const parent = await this.request('GET', `/git/commits/${this.head}`);
    const shas = new Map();
    if (blobs) {
      const todo = changes.filter((c) => !c.delete);
      let i = 0;
      const worker = async () => {
        while (i < todo.length) {
          const c = todo[i++];
          const res = await this.request('POST', '/git/blobs', { body: { content: c.content, encoding: 'utf-8' }, timeout: WRITE_TIMEOUT });
          shas.set(c.path, res.sha);
        }
      };
      await Promise.all(Array.from({ length: 8 }, worker));
    }
    const tree = await this.request('POST', '/git/trees', {
      timeout: WRITE_TIMEOUT,
      body: {
        base_tree: parent.tree.sha,
        tree: changes.map((c) => {
          if (c.delete) return { path: c.path, mode: '100644', type: 'blob', sha: null };
          if (shas.has(c.path)) return { path: c.path, mode: '100644', type: 'blob', sha: shas.get(c.path) };
          return { path: c.path, mode: '100644', type: 'blob', content: c.content };
        }),
      },
    });
    const commit = await this.request('POST', '/git/commits', {
      timeout: WRITE_TIMEOUT,
      body: { message, tree: tree.sha, parents: [this.head] },
    });
    try {
      await this.request('PATCH', `/git/refs/heads/${encodeURIComponent(this.branch)}`, {
        body: { sha: commit.sha, force: false },
      });
    } catch (e) {
      if (e.status === 422) throw new GitHubError(409, 'conflict');
      throw e;
    }
    this.head = commit.sha;
    return commit.sha;
  }
}

function encodePath(path) {
  return path.split('/').map(encodeURIComponent).join('/');
}

// The notes repository is missing at sign-in: GitHub answers 404 for a repository that does not exist AND for one the
// token cannot see (it does not leak which), so both lead to the create-or-pick step. Not a timeout (retryable) nor a
// 401/403 (token problem, handled apart).
export const isMissingRepo = (e) => e?.status === 404;
