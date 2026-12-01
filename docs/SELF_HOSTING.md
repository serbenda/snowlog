# Running Snowlog for a company

> Snowlog's code is all rights reserved ([LICENSE](../LICENSE), [ADR 0007](decisions/0007-proprietary-license.md)):
> a company needs the owner's written permission before running its own copy.

Nothing needs installing on the employees' computers: Snowlog is a static site (or one HTML file) that runs in the
browser. Notes stay end-to-end encrypted in each person's private repository on the company's GitHub.

## What the company runs
| Piece | What | Where |
|---|---|---|
| The site | The `public/` folder, unchanged except for `config.js` and the CSP | Any static web server, GitHub Pages included |
| The sign-in Worker (optional) | `worker/`: exchanges the sign-in code for a token; holds the GitHub App secret | Cloudflare Workers or any host that runs it |
| GitHub | github.com, GitHub Enterprise Cloud (`NAME.ghe.com`) or GitHub Enterprise Server | Already there |

Without the Worker, people sign in with a fine-grained personal token limited to their notes repository.

## Steps
1. On the company's GitHub, create a GitHub App (only *Contents: read and write* on repositories; callback URL: the
   site's address) and note its client ID and secret.
2. Deploy the Worker with `ALLOWED_ORIGIN` (the site's origin), `GITHUB_CLIENT_ID`, `GITHUB_WEB` (for example
   `https://acme.ghe.com`) and the secret (`wrangler secret put GITHUB_CLIENT_SECRET`).
3. Point the site at them; this also writes the CSP's `connect-src`:
   ```bash
   node scripts/configure-site.mjs --github https://acme.ghe.com --worker https://auth.acme.example --client-id Iv23… --repo acme-notes/notes
   ```
   `--repo` is only what the sign-in proposes; each person types their own. `--client-id ""` leaves only tokens.
4. `npm test` (the CSP test checks it matches the config), then publish `public/`.

## What a security team should know
- The site makes requests only to the GitHub API and the Worker (CSP `connect-src`); no analytics or third parties.
- GitHub only ever stores random file names and ciphertext ([FORMAT.md](FORMAT.md), [THREAT_MODEL.md](THREAT_MODEL.md)).
- Changing repository on a device forgets that device's copy of the previous vault's key file and credentials.
