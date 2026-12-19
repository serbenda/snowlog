# P31 — Bound the offline IndexedDB cache across repository scopes

- **Stage:** S3
- **Status:** 🏗️ in progress
- **Issue:** —
- **Dates:** 2026-12-19 → —
- **Owner approvals:** 2026-12-19 the owner asked to keep working through the audit's deferred backlog; this is the
  cache-cleanup item recorded in the 2026-12-07 audit as *"No quota/eviction for old IndexedDB cache scopes —
  switching repos leaves prior ciphertext caches indefinitely; intentional offline mirror cleared on rotation/logout,
  not a leak, just unbounded on repo switch"* (related to P29's deferred "device-aware cache budgets").

## Goal
The offline cache (`cache.js`, IndexedDB `snowlog-cache`) keeps one ciphertext mirror per repository **scope**
(`owner/repo`). Logout and key rotation already clear the active scope, but **switching repositories** leaves the
prior scope's ciphertext cached forever, so a user who moves between repositories over time (or carries scopes written
by older versions) grows the cache without bound. P31 bounds it: old, inactive scopes are pruned by a least-recently-used
policy on unlock, **without ever evicting the active repository's cache or any scope that still holds unsynced work**.

## Scope
**In (Snowlog's own code: `public/js/cache.js`, `public/js/vault.js` (one exported constant), `public/js/app.js`, tests):**
- **Scope tracking.** Each scope gets a small reserved meta record (`__scope__` → `{ v, lastUsed }`) stamped with a
  schema version (`CACHE_SCHEMA`) and a last-used timestamp. `openCache(scope)` gains a best-effort `touch()`; the app
  touches the active scope on every unlock. Scopes written by older versions have no meta and read as oldest (pruned
  first), which also cleans up accumulated pre-P31 scopes.
- **LRU eviction with a named bound.** `MAX_CACHE_SCOPES` (the active scope plus the most-recently-used others) caps how
  many scopes stay cached. A pure policy function `scopesToEvict(scopes, { activeScope, keep, now, maxAgeMs })` decides
  which to drop (least-recently-used first; an optional age threshold is supported but off by default). A DB-level
  `pruneCache(activeScope)` enumerates the scopes, reads their stamps and pending flags, and deletes the evicted ones.
- **Never evict.** The **active** scope, and any scope that still holds **pending/unsynced** work — detected by the
  presence of any of the offline-outbox records (`outbox`, `outbox-unreadable`, `pending-drawing`). A pending-but-old
  scope always stays, regardless of the bound. The pending-key names are kept in sync with `vault.js`
  (`PENDING_CACHE_KEYS`) by a test, so drift is caught.
- **Best-effort, fail-safe.** `pruneCache` and `touch()` never throw: a cleanup error (no IndexedDB, a read/delete
  failure) is swallowed and never blocks unlock or loses the active vault. The call is fire-and-forget on `enterApp`
  (online vaults only). The strict `putMany` outbox path is untouched.
- Hook it into `enterApp` (every online vault open: create, unlock, recovery) behind `!S.local`.

**Out:**
- A user-facing cache manager / UI (listing or clearing scopes by hand).
- Changing **what** is stored, the cache record shapes of real files, or the vault/crypto/key formats.
- Browser quota negotiation / a quota UI (`StorageManager.estimate` may be read to inform eviction later; not built here).
- The separate deferred items: worker offload and incremental indexing (their own phases).
- Any change to the P28/P29 engine contract or the copied engine files; any new network destination, CSP change,
  dependency or stored-data shape (pruning only deletes ciphertext already cached locally).

## Acceptance criteria
- [ ] Switching between more than `MAX_CACHE_SCOPES` repositories over time prunes the least-recently-used inactive
      scopes; the cache does not grow without bound.
- [ ] The **active** scope is never evicted.
- [ ] A scope that still holds an offline outbox, a retained unreadable outbox or a pending drawing is never evicted,
      however old it is.
- [ ] A cleanup error (no IndexedDB / failing delete) is swallowed and does not block unlock or lose the active vault.
- [ ] Logout and key-rotation clearing are unchanged; the active offline mirror still works fully offline.
- [ ] Unit tests for scope tracking + the eviction policy, and a real-IndexedDB e2e that prunes old scopes while the
      active and a pending one survive.
- [ ] `npm test`, `npm run test:e2e`, Semgrep `p/default`, `test-guard.sh`, `test-check-records.sh`,
      `test-githooks.sh` and both portable builds pass.

## Plan
1. `docs: plan P31` (this file, ROADMAP row, STATE, WORKLOG).
2. `feat(cache)`: scope meta + `touch()`, `MAX_CACHE_SCOPES`/`CACHE_SCHEMA`/`PENDING_KEYS`, the pure `scopesToEvict`
   and the DB-level `pruneCache`; export `PENDING_CACHE_KEYS` from `vault.js`; wire `maintainCache` into `enterApp`.
   Unit tests (policy + fake-IndexedDB prune + the key-sync check) and a real-IndexedDB e2e.
3. `npm test` + e2e + scanners + both builds; then `/close-phase`.

## Security impact
Storage housekeeping only. No new entry point, network destination, CSP change, dependency or stored-data **shape**:
pruning only **deletes** ciphertext that is already cached locally, and the new meta record holds a schema version and a
timestamp — no secret, no plaintext. It touches THREAT_MODEL's *"A storage failure is reported as an offline save, or
an unreadable outbox is silently lost"* and *"What stays on the device"* only to make them **tighter** (less stale
ciphertext retained): the never-evict rule for pending/unsynced scopes preserves the "offline work is never silently
lost" invariant, and the best-effort handling preserves "a cache failure never undoes a commit or a rotation". Rotation
and logout clearing are unchanged. No change expected to the threat model's controls (reviewed at close).

## Risks and open questions
- Pending detection is by **presence** of an outbox/pending-drawing record. An empty record that lingered would make a
  scope look pending and keep it — fail-safe (non-destructive), consistent with "a pending-but-old scope stays".
- The scope separator is `|` and `owner/repo` cannot contain it, so splitting a cache key on the first `|` recovers the
  scope unambiguously.

---

## Result
_(filled in at close)_
- **PR:** —
