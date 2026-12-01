# 0010 — A portable file that opens the vault on GitHub

- **Status:** accepted
- **Date:** 2026-12-01

## Context
On company computers nothing can be installed (owner, 2026-12-01). The online version needs only a browser, but
some networks block the site or the sign-in Worker. The portable file opens from disk with no network, so its notes
are plain `.md` files on that computer, readable by anyone with access to it, and not in step with the vault on
GitHub. GitHub's API itself is usually reachable, and it answers pages opened from disk (CORS `*`, checked).

## Options
| Option | Pros | Cons |
|---|---|---|
| A. A second portable file, `snowlog-portable-github.html`: the same code, CSP `connect-src` only the GitHub API, personal tokens | Same encryption and vault as online; nothing installed; only GitHub's API is contacted | Device state lives in `file://` storage, which some browsers share between local files |
| B. Let the existing portable file connect | One file | Breaks the promise that it makes no connection at all |
| C. An encrypted local folder | No network needed | Doesn't keep home and work in step; still worth doing later |

## Challenge
- *Does a second file weaken the offline one?* No: the switch is added at build time, and a test checks the
  offline file still has `connect-src 'none'` and that both files are otherwise identical.
- *`file://` storage shared with other local HTML files?* It holds the public `vault.json`, credentials encrypted
  with the data key, the epoch and sequence numbers, and ciphertext. Another local file could read ciphertext
  (useless) or delete or lower the epoch and sequence, which weakens only this device's check against an older
  vault put back (R-002), not the encryption. Documented in the threat model.
- *Why not "Sign in with GitHub"?* GitHub can't redirect back to a file on disk.

## Decision
Option A. Option C stays on the list.

## Consequences
- The site offers both portable files; CI and Pages build both (`node scripts/build-portable.mjs --github`).
- VISION's CSP rule names the exception.
