# P31 — Bound the offline IndexedDB cache across repository scopes

- **Stage:** S3
- **Status:** ✅ done
- **Issue:** —
- **Dates:** 2026-12-19 → 2026-12-19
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
- **Eviction policy and its bound:** LRU. A named constant `MAX_CACHE_SCOPES = 5` (in `cache.js`) caps how many
  repository scopes stay cached — the active scope plus the four most-recently-used others. On every online vault open
  the app stamps the active scope's last-used time and prunes the least-recently-used **inactive, non-pending** scopes
  past the bound. The policy is a pure function, `scopesToEvict(scopes, { activeScope, keep, now, maxAgeMs })`, so it
  is fully unit-tested; an optional `maxAgeMs` threshold is supported (evicts anything older than the age) but is off
  by default — only the count bound is used in the app.
- **What is never evicted, and how "pending/unsynced" is detected:** the **active** scope is always excluded, and so
  is any scope that still holds unsynced work — detected by the **presence** of any record whose key suffix is in
  `PENDING_KEYS = ['outbox', 'outbox-unreadable', 'pending-drawing']` (the offline outbox, a retained outbox no key
  could open, or a drawing pending since a lock). These are the records `vault.js` writes only locally; the
  authoritative list is `vault.js`'s exported `PENDING_CACHE_KEYS`, and a unit test asserts the two stay in step. A
  pending scope stays regardless of age or the bound (presence-based detection is fail-safe: a lingering empty record
  would only keep a scope, never drop one with work). Scopes from before P31 have no meta record and read as oldest
  (`lastUsed = 0`), so they are pruned first — this also clears accumulated pre-P31 scopes.
- **Best-effort / fail-safe:** `pruneCache` and `touch()` never throw; any error (no IndexedDB, a failed enumeration
  or delete) is swallowed and `pruneCache` returns `[]`. `maintainCache()` is fired without `await` on `enterApp`
  (online vaults only, `!S.local`), so it never blocks or delays entering the app, and the strict `putMany` outbox
  path is untouched. Rotation/logout clearing is unchanged; the active offline mirror still works fully offline.
- **How it was tested:** `npm test` 360/360 (9 new cache tests — the policy's active/pending/LRU/max-age cases, the
  `touch` stamp, DB-level prune keeping active + pending and dropping the oldest, a pre-P31 (no-meta) scope pruned
  first, the best-effort swallow with no IndexedDB and with a failing enumeration, and the cache↔vault pending-key
  sync check). `npm run test:e2e` 43/43 in Chrome (new: a real-IndexedDB prune to a bound of 3 that keeps the active
  scope and a scope with an offline outbox and drops the three oldest inactive scopes, asserting both the returned
  eviction list and the surviving/removed records). Semgrep `p/default` over `public` + `tests`: 0 findings.
  `check-records.sh`, `test-check-records.sh`, `test-guard.sh` and `test-githooks.sh` pass; both portable builds
  (47 modules, 1339 KB). (`shellcheck` not run here — not installed in this environment; no shell scripts changed.)
- **Security impact (reviewed at close):** no change to THREAT_MODEL's controls. The change only **deletes** locally
  cached ciphertext already covered by the "What stays on the device" / IndexedDB rows and makes the device retain
  **less** stale ciphertext; the never-evict rule for pending/unsynced scopes preserves the "offline work is never
  silently lost" invariant, and the best-effort handling preserves "a cache failure never undoes a commit or a
  rotation". No new entry point, network destination, CSP change, dependency or stored-data shape.
- **What was left out and why:** a user-facing cache manager/UI, browser quota negotiation / a quota UI
  (`StorageManager.estimate`), and the separate deferred items (worker offload, incremental indexing) — all out of
  scope. Age-based eviction (`maxAgeMs`) is implemented in the policy and tested but not wired into the app (the count
  bound suffices for now; a device-aware budget can turn it on later).
- **Cross-review fix (2026-12-19, from the Codex adversarial pass; phase stays ✅):** one HIGH data-loss race fixed,
  with a concurrency regression test.
  - **TOCTOU in `pruneCache`.** `hasPending` came from the initial `getAllKeys()` snapshot, but each eviction deleted
    the scope in a SEPARATE later transaction, so in Snowlog's multi-tab setup a concurrent `putMany` committing an
    `outbox`/`outbox-unreadable`/`pending-drawing` to a candidate scope AFTER enumeration but BEFORE deletion was
    silently range-deleted — lost work whose write had already landed. Fixed by (1) **atomic recheck+delete**:
    `pruneScopeIfIdle` re-reads the scope's pending keys and deletes its range in ONE readwrite transaction (IndexedDB
    serialises overlapping readwrite transactions within and across tabs, so a racing pending commit is either seen
    pending → not deleted, or lands after the delete → survives; no window); and (2) a **cross-tab gate**: an open
    vault holds a SHARED Web Lock `snowlog-cache-active:<scope>` (`holdActiveScope`, taken in `maintainCache`, released
    in `wipe`), and `pruneCache` claims each candidate EXCLUSIVELY with `ifAvailable` before deleting, so a scope
    active in another tab (or any case where Web Locks are unavailable) is skipped, not deleted. Still fully
    best-effort/fail-safe — a prune error returns `[]` and never blocks unlock, and the active/pending scopes are
    never evicted.
  - Tests: unit — a pending write landing (via the claim seam) between enumeration and the delete leaves the scope and
    its outbox intact; a scope another tab holds active is skipped (stub gate and a real shared Web Lock held by
    `holdActiveScope`); the Web-Locks-unavailable fallback prunes nothing. e2e (real Chrome IndexedDB) — a race where
    an outbox is committed just before the atomic recheck+delete, and the scope keeps its queued work.
  Re-verified: `npm test` 364/364; `npm run test:e2e` 44/44 (Chrome); Semgrep `p/default` 0 findings;
  check-records/guard/githook self-tests and both portable builds (47 modules, 1343 KB) pass.
- **Second cross-review fix (2026-12-19, MED; phase stays ✅):** the active-scope shared lock was acquired too late.
  `enterApp` fired `maintainCache()` (→ `holdActiveScope`) un-awaited and only AFTER `loadIndex` had read the scope's
  cache, so if another tab held the exclusive prune claim then, the activating tab could lose its cached index and
  uncached notes (the atomic recheck still protected pending writes, but not cached-but-not-pending data). Fixed: a new
  `holdCacheScope(scope)` acquires and HOLDS the shared lock BEFORE any cache read — awaited right before `loadIndex`
  in `afterUnlock` and the recovery handlers (and before `Share.recoverShared`) — so a prune can't delete a scope this
  tab is activating or using; while the lock is held an exclusive prune claim is refused. The lock is tied to a
  generation token (the lock object's identity) so a stale queued acquisition from a previous scope can't linger, and
  it is abortable via an `AbortSignal` so `wipe()`/`releaseCacheLock()` removes a still-queued request from the Web
  Lock queue (no leak). `holdActiveScope` gained `{ signal }`; recovery failures release the lock; `enterApp` still
  runs the idempotent acquire + touch + prune (covers a freshly created vault). Ordering now: acquire-shared →
  read-cache/loadIndex → activate, so an exclusive-first prune can no longer evict an activating or active scope.
  Tests: unit — exclusive-first (a shared acquisition waits for the exclusive claim to release, then holds, and
  thereafter an exclusive claim is refused) and abort-on-wipe (a queued acquisition aborts and leaves no lingering
  shared holder).
  Re-verified: `npm test` 366/366; `npm run test:e2e` 44/44 (Chrome); Semgrep `p/default` 0 findings;
  check-records/guard/githook self-tests and both portable builds (47 modules, 1346 KB) pass.
- **Design change — cross-tab locking → recency + heartbeat (2026-12-21, commit f9eaf3a; phase stays ✅):** the live
  cross-tab Web Lock kept producing subtle lifecycle bugs (queued-lock-as-held re-entrancy; release not tied to the
  owning activation) across several adversarial passes, for a low-value storage-bounding feature. Since the cache is a
  reconstructible mirror of GitHub and the only hard requirement is never losing UNSYNCED work (which the atomic
  pending recheck already guarantees with no lock), the whole lock machinery
  (`holdActiveScope`/`holdCacheScope`/`claimScope`/`cacheLock`/the abort plumbing) was removed and replaced with a
  recency guard: a scope used within `CACHE_ACTIVE_WINDOW_MS` (1 day) is never pruned, and while a vault is open its
  scope's `lastUsed` is stamped on a 5-minute heartbeat (started in `maintainCache`, stopped in `wipe`). A scope open —
  or recently open — in any tab stays well inside the window, so it is never pruned by another tab, with no lock
  handshake to go wrong. The atomic pending recheck+delete is unchanged.
- **Follow-up MED fix (2026-12-21; phase stays ✅):** made the recency guard atomic and closed an activation-read gap.
  (1) `pruneScopeIfIdle` now also re-reads the scope's `lastUsed` in the SAME transaction as the pending keys and the
  delete, and skips the delete when it is within the window (`pruneCache` passes `now`/`windowMs`) — so a heartbeat
  `touch` from another tab that commits between candidate selection and the delete is seen and saves the scope (IDB
  serialises the transactions); the recency guard no longer trusts only the stale enumeration snapshot. (2) Every
  activation path awaits an initial `stampActiveScope()` before its first cache read (`afterUnlock` before
  `loadIndex`, solo recovery before `loadIndex`, shared recovery before `Share.recoverShared`), so an activating scope
  is within the window before any other tab can prune it. Net: no unsynced write can be lost (atomic pending recheck),
  and an open or recently-open scope is, in all but one narrow race, not pruned by another tab (atomic recency
  recheck + pre-read stamp + heartbeat).
- **Known limitation (accepted, not a durability bug):** the recency guard reduces but does not fully exclude a
  cross-tab prune of a *just-activating* scope. If another tab's prune readwrite transaction is already created before
  the activating tab's `stampActiveScope()` transaction, IndexedDB serialises the stamp behind it, the prune sees the
  old `lastUsed` and deletes the scope, and the queued stamp only recreates the meta record. The activating tab then
  can't open that repo **offline** until it reconnects (the cache is a reconstructible GitHub mirror, so this is a
  re-fetch, never data loss — and unsynced work is still protected by the atomic pending recheck). Fully closing it
  needs a cross-tab lease/lock that prune acquires exclusively and activation acquires before its first read; that
  machinery was deliberately removed this phase because it kept producing lifecycle bugs for a low-value,
  reconstructible-cache feature. Deferred as a follow-up if it ever proves to matter in practice.
  Tests: unit — a heartbeat touch committed between enumeration and the delete leaves the scope and its cache intact
  (atomic recency recheck); the atomic pending test kept. e2e (real Chrome IndexedDB) — a scope stamped in use (as
  activation does before loadIndex) survives a concurrent prune; the pending real-IDB test kept.
  Final design: safety window `CACHE_ACTIVE_WINDOW_MS` = 1 day, heartbeat `CACHE_TOUCH_INTERVAL_MS` = 5 min,
  bound `MAX_CACHE_SCOPES` = 5.
  Re-verified: `npm test` 363/363; `npm run test:e2e` 45/45 (Chrome); Semgrep `p/default` 0 findings;
  check-records/guard/githook self-tests and both portable builds (47 modules, 1345 KB) pass.
- **PR:** #55 (open; development → main).
