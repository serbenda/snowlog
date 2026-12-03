# Running Snowlog for a company

> Snowlog's code is all rights reserved ([LICENSE](../LICENSE), [ADR 0007](decisions/0007-proprietary-license.md)):
> a company needs the owner's written permission before running its own copy.

Nothing needs installing on the employees' computers: Snowlog is a static site (or one HTML file) that runs in the
browser. Notes stay end-to-end encrypted in each person's private repository on the company's GitHub.

## What the company runs
| Piece | What | Where |
|---|---|---|
| The site | The `public/` folder, unchanged except for `config.js` and the CSP | Any static web server, GitHub Pages included |
| GitHub | github.com, GitHub Enterprise Cloud (`NAME.ghe.com`) or GitHub Enterprise Server | Already there |

Each person uses a fine-grained personal token limited to their notes repository: there is no sign-in service to
run ([ADR 0011](decisions/0011-token-only-access.md)).

## Steps
1. Point the site at the company's GitHub; this also writes the CSP's `connect-src`:
   ```bash
   node scripts/configure-site.mjs --github https://acme.ghe.com --repo acme-notes/notes
   ```
   `--repo` is only what the sign-in proposes; each person types their own.
2. If the company limits personal tokens (an organization policy for fine-grained tokens), allow them for the notes
   repositories, with *Contents: read and write*.
3. `npm test` (the CSP test checks it matches the config), then publish `public/`.
4. For computers where nothing can be installed, build the portable file for the company's GitHub:
   `node scripts/build-portable.mjs --github` (its CSP comes from `config.js`) and hand out
   `dist/snowlog-portable-github.html`.

## Company rules
`config.js` → `policy` says what this copy offers ([P13](phases/P13-company-rules.md)). Left out, everything is
allowed.

| Rule | What it does |
|---|---|
| `allowedOwners: ['acme']` | Only repositories of these owners (people or organizations) at sign-in and in the agent server. `[]` = any. |
| `maxLockMinutes: 15` | The longest lock a person can choose (the app and the agent server). `0` = up to 240. |
| `localFolders: false` | No notes in a folder or in the browser without GitHub. |
| `portable: false` | No portable files: no download links, and `build-portable.mjs` builds nothing. |
| `backups: 'encrypted'` | `'all'`, `'encrypted'` (no unencrypted export) or `'none'`. |
| `agentAccess: false` | The agent server for AI assistants does not start. |

`npm test` checks that the proposed repository and `lockAfterMinutes` keep these rules. They shape this copy; a
person who runs another copy, or changes their own browser, is not stopped by them. The limits that hold are on
GitHub (who may create repositories, the organization's fine-grained token policy, Enterprise IP allow lists) and on
the managed computers (which sites and files they may open).

## What a security team should know
The [security white paper](SECURITY_WHITEPAPER.md), the [accessibility report](ACCESSIBILITY.md) and each release's
SBOM (`snowlog-sbom.cdx.json`) are written for them. In short:
- The site makes requests only to the GitHub API (CSP `connect-src`); no analytics, third parties or sign-in service.
- GitHub only ever stores random file names and ciphertext ([FORMAT.md](FORMAT.md), [THREAT_MODEL.md](THREAT_MODEL.md)).
- The token is kept in the browser encrypted with the vault's key; a classic token (every repository) is refused.
- Changing repository on a device forgets that device's copy of the previous vault's key file and credentials.
