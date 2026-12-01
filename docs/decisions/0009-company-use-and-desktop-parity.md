# 0009 — Company use, and the day-to-day features of desktop notes apps

- **Status:** accepted; the sign-in Worker part superseded by [0011](0011-token-only-access.md)
- **Date:** 2026-12-01

## Context
The owner wants Snowlog to beat the desktop Markdown notes apps day to day and to be usable inside a company.
Today it is built around one person: the notes repository, the GitHub host (`github.com`) and the sign-in Worker
are fixed in `config.js`, and there is no way for a company to run its own copy, set rules for its people or share
a vault between colleagues. Some everyday features of desktop notes apps are missing (footnotes, block references,
panes side by side, a properties editor, table views).

## Options
| Option | Pros | Cons |
|---|---|---|
| A. Two new stages after the first release: S4 day-to-day parity, S5 company use (any GitHub, self-hosting, policies, shared vaults, managed installs, documents a security team asks for) | Keeps every rule of VISION (no backend, end-to-end encryption, no dependencies); each phase small and testable | Long; shared vaults need careful cryptography |
| B. A hosted service with accounts and a server that stores keys | What companies are used to | Breaks the core promise (nobody else can read the notes) and VISION's "no backend" |
| C. Stay personal | Nothing to do | Doesn't meet the goal |

## Challenge
- *Does company use break "no server of its own"?* No: a company runs its own static copy and its own sign-in
  Worker against its own GitHub (github.com, GitHub Enterprise Cloud with data residency, or GitHub Enterprise
  Server). Snowlog's author runs nothing for them.
- *Shared vaults and end-to-end encryption?* Each member gets their own key slot (the data key wrapped for them);
  removing a member is a key rotation. Designed and reviewed in its own phase before any code.
- *Licence?* The code stays all rights reserved (ADR 0007): a company needs the owner's written permission. The
  phases build what such a permission would cover; they don't change the licence.

## Decision
Option A. S5's first phase (P07: any GitHub host, any repository, self-hosting) comes first because nothing else
for companies works without it.

## Consequences
- `config.js` grows a `github` block (web, API and GraphQL addresses) and the app lets each person pick their own
  repository; the CSP must list the same hosts (tested).
- VISION's "Who it is for" adds companies that run their own copy.
- Company licences are the owner's decision, outside the code.
