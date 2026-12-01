# Deployment

Snowlog needs only GitHub: a static site, the private notes repository and a personal token per person. There is
no sign-in service ([ADR 0011](decisions/0011-token-only-access.md)).

## 0. Publish the site

1. In this repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Merge the `development` PR into `main`. The *Publish to GitHub Pages* workflow deploys the `public/` folder.
3. The site is at **https://snowlog.bendi.dev/** (custom domain set in Settings → Pages → Custom domain). Use that
   URL in the next steps.

The notes repository `serbenda/snowlog-notes` must exist, be **private** and may be empty.

## The token

1. Open Snowlog, write the notes repository (`owner/name`) and click **1. Create the token on GitHub**: GitHub's form
   opens filled in (name, owner, one year, *Contents: read and write*).
2. **Repository access:** *Only select repositories* → `snowlog-notes` (GitHub doesn't let the link choose it).
3. Generate it, copy it, paste it in Snowlog and check the expiry date (Snowlog reminds you two weeks before).
4. The first time it asks you to create the vault: choose a long passphrase and **write the recovery code down on
   paper**.

The token is stored in the browser encrypted with your key; without the passphrase it is useless. To renew it:
menu ⋯ → **Change the GitHub token…** (the new one is checked before it replaces the old one).

## Current setup

- Published at https://snowlog.bendi.dev/ with GitHub Pages (source: GitHub Actions) from `main`.
- Access with a fine-grained personal token. The earlier sign-in with GitHub (a GitHub App and a Cloudflare Worker)
  was removed on 2026-12-01: the owner can delete the Worker `snowlog-auth` in Cloudflare and the GitHub App
  `snowlog-serbenda` in GitHub → Settings → Developer settings.

## If something goes wrong

- **Revoke all access:** delete the token in <https://github.com/settings/personal-access-tokens>.
- **Forgot the passphrase:** on the unlock screen, *I forgot the passphrase*, and enter the recovery code.
- **Recover a deleted note or an older version:** menu ⋯ → *Version history…*; a deleted note is also in the notes
  repository's history.
- **Change device:** paste a token (the same or a new one) and unlock with the same passphrase.
