# 0011 — Access to GitHub with a personal token only: no sign-in service

- **Status:** accepted
- **Date:** 2026-12-01
- **Supersedes:** the sign-in Worker parts of [0009](0009-company-use-and-desktop-parity.md)

## Context
"Sign in with GitHub" needed a GitHub App and a Cloudflare Worker that held the app's client secret and exchanged
the sign-in code for a token (GitHub requires the secret, and its token endpoint can't be called from a page). The
owner doesn't want dependencies beyond GitHub. A Worker on `workers.dev` is also often blocked on company networks,
and it was the only piece that needed its own deployment, secret and PKCE work (R-003).

## Options
| Option | Pros | Cons |
|---|---|---|
| A. Fine-grained personal token only, with GitHub's form filled in by a link, a reminder before it expires and a way to renew it inside the app | No service but GitHub; works the same online, in both portable files, in the desktop app and for companies; least privilege (one repository, Contents) | One manual step on GitHub; expires (up to a year) |
| B. Keep the Worker, on the owner's domain and with PKCE | One click to sign in | A Cloudflare dependency, a secret to keep, blocked on some networks |
| C. GitHub's device flow | No secret | GitHub's endpoints can't be called from a page: only the desktop app and the agent |

## Challenge
- *Isn't a pasted token less safe?* It is limited to the notes repository and stored encrypted with the data key;
  classic tokens are refused. The OAuth token had the same access.
- *What about people already signed in?* Their stored session keeps working until it expires (8 hours); then they
  are asked for a token. Nothing else changes.

## Decision
Option A. The Worker and its tests are removed; the CSP allows only the GitHub API. The device flow may come later
for the desktop app only.

## Consequences
- R-003 (no PKCE) is closed: there is no sign-in redirect any more.
- The owner can delete the Cloudflare Worker `snowlog-auth` and the GitHub App `snowlog-serbenda`.
- `configure-site.mjs` only takes the GitHub address and the proposed repository.
