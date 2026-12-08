# P27 — Security and robustness audit fixes

- **Stage:** S3
- **Status:** ✅ done
- **Issue:** —
- **Dates:** 2026-12-07 → 2026-12-08
- **Owner approvals:** 2026-12-07 "haz todos" (fix every finding in the Codex security and robustness audit)

## Goal
Close every finding from the 2026-12-07 audit: revoked recovery credentials really stop opening future data,
concurrent and offline work is durable and authorised at commit time, and large or stalled operations fail safely.

## Scope
**In:**
- Recovery renewal by key rotation for solo and shared vaults; honest passphrase-change copy; no stale
  `vault.json` retry after a conflict.
- Atomic offline persistence, retained unreadable outboxes, agent offline rollback, replay checks in conflict paths,
  serialised vault mutations and retry-time uniqueness/authorisation checks.
- Pending drawing recovery across lock/unlock; settings patches; unambiguous agent note lookup; atomic agent moves;
  secret-bearing and out-of-scope metadata hidden from assistants; revision-aware parsed-note caching.
- Fine-grained tokens for newly entered credentials; bounded imports and a 512 MB ceiling for backup and rotation;
  aborting timed-out service-worker requests; tests and the affected security/agent documentation.
- Record the owner-only Pages workflow change: add `if: github.ref == 'refs/heads/main'` to the deploy job.

**Out:**
- Editing `.github/workflows/pages.yml`; it is owner-only.
- New dependencies, a vault-format migration, relaxed CSP, or access to real notes/GitHub accounts.
- A new audit or changes outside the 18 reported findings.

## Acceptance criteria
- [x] Renewing solo or shared recovery rotates the data key, re-encrypts the vault, removes old shared recovery
  slots/identities/index entries, and retained historical credentials cannot read content created afterwards.
- [x] Security metadata conflicts fail with `busy`; vault mutations are serialised without re-entrancy deadlocks;
  every retry rechecks agent scope and path uniqueness.
- [x] An offline note, index and outbox are one durable transaction; a failed transaction is reported as not stored;
  an unreadable outbox is retained and notified; agent offline writes are discarded and the vault is marked stale.
- [x] Conflict resolution rejects replaced ciphertext before decryption, settings save as field patches, agent note
  basenames must be unique, and agent moves commit the rename and rewritten links together.
- [x] Drawing bytes survive a pending or failed save across lock/unlock and can be retried; dirty state clears only
  after a successful save.
- [x] Agent caches use the full note version; secret-bearing paths are not shared; status metadata follows scope;
  newly entered credentials must be fine-grained tokens.
- [x] Imports read at most eight files at once; backup and rotation reject vaults above the documented 512 MB
  attachment ceiling with a clear message; service-worker timeouts abort their request and clear their timer.
- [x] Every fix has a regression test, every new visible string is translated to all seven non-English languages,
  the affected promises in THREAT_MODEL, RISKS, SECURITY_WHITEPAPER and AGENT_ACCESS are accurate, and the portable
  cache/build metadata is updated if a module changes.
- [x] `npm test` and the Chrome e2e suite pass, followed by every Verify command in `docs/SETUP.md`.

## Plan
1. Make vault commits safe under conflict and concurrency: serialise `apply`, add retry guards and in-mutation
   uniqueness checks, reject stale security metadata, check replay fingerprints, patch settings and make moves
   atomic; add focused vault and agent tests.
2. Make local failure durable and explicit: atomic cache multi-put, retained unreadable outboxes and notice, agent
   offline rollback/staleness, and pending drawing recovery; update the in-memory store and UI/e2e tests.
3. Make credentials and sharing honest: rotate for solo/shared recovery renewal, remove old shared recovery material,
   require newly entered fine-grained tokens, translate the new explanations and test historical credentials.
4. Tighten assistant boundaries: re-authorise every write attempt, cache by `verOf`, hide secret-bearing metadata,
   scope status fields, reject ambiguous basenames and test every mutating tool affected.
5. Bound resource and network work: eight-file import batches, the documented 512 MB backup/rotation ceiling and
   an aborting service-worker timeout; add unit/e2e coverage.
6. Update the security, agent and phase records; run all Verify commands; close P27. Leave the Pages guard as an
   exact owner item in this phase and STATE.

## Security impact
- Fixes 18 findings: three High, eleven Medium and three Low verified ones, plus one Medium suspicion about the
  Pages configuration.
  The controls are exercised with dummy vaults only: historical credential revocation, conflict/retry races,
  transactional storage failures, final-attempt authorisation, ciphertext replay and secret-bearing metadata.
- No cryptographic primitive, CSP, external connection, dependency or plaintext storage is added. Recovery renewal
  deliberately rotates the data key; passphrase changes remain re-wraps and the UI/documentation states their
  history limitation.
- Shared-vault recovery rotation must keep the documented member ceiling and remove every old recovery reference in
  the same commit. Agent writes must be authorised against the same freshly loaded index they commit.

## Risks and open questions
- Rotation touches every encrypted object and can be expensive; the 512 MB attachment ceiling prevents predictable
  browser exhaustion and must be documented before it is enforced.
- Retaining an unreadable encrypted outbox avoids silent loss but requires a clear, non-secret notice and a later
  successful unlock path; explicit discard is not added in this phase.
- **Owner item:** in `.github/workflows/pages.yml`, add `if: github.ref == 'refs/heads/main'` to the deploy job, then
  confirm the `github-pages` environment is restricted to `main`.

---

## Result
- **What was done:** everything in *In*, plus the fixes from three reviews of the first implementation: the cache is
  best effort except the offline transaction (unlocking without IndexedDB, commits and rotations that landed are
  never undone, sign-out always wipes); a rotation keeps unreadable outboxes and pending drawings and runs in the
  mutation queue; the keyring is read only when a local record needs it; pending drawings are kept per drawing with
  the version they were drawn on and merged on retry; one drawing save per state; recovery renewal saves first; a
  refused `vault.json` fetches the head; AI settings patched field by field; secret paths only hidden when hiding is
  on; template folder first; clear errors for notes deleted elsewhere and moves whose linker changed; a warning
  before locking loses a note; the shared-vault member limit documented; ADR 0003 amended; serde_json 1.0.157.
- **How it was tested:** `npm test` 304/304; the full e2e suite in Google Chrome 26/26; `test-guard.sh`,
  `test-check-records.sh` and `test-githooks.sh` pass; Semgrep `p/default` on `public` and `agent`: 0 findings.
  Every fix has a test that fails without it (unit tests for vault, cache, shared, agent; source checks in
  `app-robustness.test.mjs` for the interface's save and lock order; e2e for renewal, settings and tokens).
- **What was left out and why:** the owner-only Pages condition (below). The web app's rename stays two commits
  (rename, then links): making it one would change offline and local-folder renames too; the docs say so.
  `shellcheck` is not installed on this computer (CI runs it). Above 512 MB of attachments, backup and rotation are
  refused (R-010).
- **Lessons learned:** authorization and uniqueness belong inside the exact retry attempt that commits; a cache that
  is only a cache must never fail what it caches, while the one record that exists only on the device must fail
  loudly; key rotation and passphrase re-wrapping must never be described as equivalent revocation.
- **PR:** the next development → main PR.
