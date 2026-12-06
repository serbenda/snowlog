// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// A session with the vault: the DEK lives only in this process's memory and is forgotten on lock
// (by hand or after `lockAfterMs` without use). The passphrase is asked for with `askPassphrase` and
// discarded as soon as the key is derived: it is never returned, stored or included in errors.

import { Vault } from '../public/js/vault.js';
import * as C from '../public/js/crypto.js';
import { isShared } from '../public/js/members.js';
import { openShared, readIdentities } from '../public/js/shared.js';
import { CONFIG } from '../public/js/config.js';
import { parseNote } from '../public/js/noteindex.js';
import { workspaceSettings } from '../public/js/templates.js';

export class SessionError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

export class Session {
  // maxUnlockedMs: however busy the agent keeps it, the vault locks this long after it was unlocked (the user types
  // the passphrase again), so a looping agent can't keep it open for ever.
  // state: the highest key epoch and index sequence opened before (agent/state.js), or null not to check them.
  constructor({ repo, askPassphrase, lockAfterMs = CONFIG.lockAfterMinutes * 60000, maxUnlockedMs = 8 * 3600000, refreshMs = 10000, attempts = 3, state = null }) {
    this.repo = repo;
    this.state = state;
    this.maxUnlockedMs = maxUnlockedMs;
    this.unlockedAt = 0;
    this.maxTimer = null;
    this.askPassphrase = askPassphrase;
    this.lockAfterMs = lockAfterMs;
    this.refreshMs = refreshMs;
    this.attempts = attempts;
    this.vault = null;
    this.parsed = new Map(); // id → parsed note (parseNote), per version
    this.timer = null;
    this.freshAt = 0;
    this.lockedReason = null;
  }

  get unlocked() {
    return !!this.vault;
  }

  async unlock() {
    if (this.vault) return this.vault;
    const vaultFile = await Vault.fetchVaultFile(this.repo);
    if (!vaultFile) throw new SessionError('no_vault', 'There is no Snowlog vault in this repository.');
    // What this agent opened before. Lost numbers for a clone it has opened are not taken as "nothing seen yet".
    const known = this.state ? this.state.load() : null;
    if (this.state && !known && this.state.seenBefore()) {
      throw new SessionError('state_missing', `The record of the newest key and index this agent has opened is missing (${this.state.path || 'memory'}). It protects against an older key being put back. If you deleted it on purpose, start the server once with --reset-state.`);
    }
    let message = 'Snowlog vault passphrase';
    let opened = null;
    for (let i = 0; i < this.attempts && !opened; i++) {
      const secret = await this.askPassphrase(message);
      if (secret == null) throw new SessionError('cancelled', 'Unlock cancelled.');
      try {
        // A shared vault (P14) opens with this person's identity: the passphrase is theirs, not the creator's.
        opened = isShared(vaultFile)
          ? await openShared(vaultFile, secret, { identities: await readIdentities(this.repo) })
          : await C.openVault(vaultFile, secret);
        if (!opened?.dek) opened = null;
      } catch {
        message = 'Wrong passphrase. Type the Snowlog passphrase again';
      }
    }
    if (!opened) throw new SessionError('bad_secret', 'Wrong passphrase.');
    // The epoch is sealed in the slot (only the passphrase can make one): lower than one opened before means an older
    // vault.json was put back, perhaps to bring back a key that leaked.
    if (known && Number.isInteger(opened.epoch) && opened.epoch < known.epoch) {
      throw new SessionError('rolled_back', 'The vault file (.snowlog/vault.json) is older than one this agent has opened: it may have been put back on purpose. It is not used. Check the repository\'s history.');
    }
    this.state?.save({ epoch: opened.epoch || 0 });
    const vault = new Vault(this.repo, opened.dek, {
      author: 'assistant',
      knownSeq: this.state ? () => this.state.seq() : null,
      // After a commit has landed: a failed write of the record must not turn it into a failed tool call (the
      // assistant would retry and write twice). It is reported, and the next unlock checks again.
      onSeq: this.state ? (seq) => {
        try {
          this.state.save({ seq });
        } catch (e) {
          process.stderr.write(`snowlog-mcp: could not keep the index sequence (${e.code || e.name})\n`);
        }
      } : null,
    });
    try {
      await vault.loadIndex();
    } catch (e) {
      if (e.message === 'index_rolled_back') throw new SessionError('rolled_back', 'The index of the notes (.snowlog/index.enc) is older than one this agent has opened: it may have been put back on purpose. It is not used. Check the repository\'s history.');
      throw e;
    }
    this.vault = vault;
    this.freshAt = Date.now();
    this.unlockedAt = Date.now();
    this.lockedReason = null;
    if (this.maxTimer) clearTimeout(this.maxTimer);
    this.maxTimer = setTimeout(() => this.lock('max_time'), this.maxUnlockedMs);
    this.maxTimer.unref?.();
    this.touch();
    return vault;
  }

  // Runs an operation; the idle lock waits for it to finish.
  async hold(fn) {
    this.busy = (this.busy || 0) + 1;
    try {
      return await fn();
    } finally {
      this.busy -= 1;
      if (this.vault) this.touch();
    }
  }

  lock(reason = 'manual') {
    this.vault = null; // the DEK and the decrypted notes are left without references
    this.parsed.clear();
    this.lockedReason = reason;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.maxTimer) clearTimeout(this.maxTimer);
    this.maxTimer = null;
  }

  touch() {
    if (this.timer) clearTimeout(this.timer);
    if (!this.lockAfterMs) return;
    // Never in the middle of an operation: it waits for it to end and counts from there.
    this.timer = setTimeout(() => (this.busy ? this.touch() : this.lock('idle')), this.lockAfterMs);
    this.timer.unref?.();
  }

  // A vault ready to use: unlocks if needed and brings in what other devices changed.
  async open({ refresh = false } = {}) {
    if (!this.vault) {
      await this.unlock();
    } else if (refresh || Date.now() - this.freshAt > this.refreshMs) {
      try {
        await this.repo.fetchHead();
        await this.vault.loadIndex();
      } catch (e) {
        if (e.message === 'key_changed') {
          // The key was rotated from the app: the passphrase must be asked for again.
          this.lock('key_changed');
          await this.unlock();
        } else if (e instanceof TypeError) {
          throw new SessionError('offline', 'No connection to the notes repository.');
        } else throw e;
      }
      this.freshAt = Date.now();
    }
    this.touch();
    return this.vault;
  }

  // After writing: if Vault went offline, what was written is only in memory. It says so.
  assertSaved() {
    if (this.vault?.offline) {
      throw new SessionError('offline', 'Offline: the change was not uploaded. Try again with a connection.');
    }
  }

  settings() {
    return workspaceSettings(CONFIG.workspace, this.vault?.getSettings() || {}, this.vault?.index);
  }

  // Every note, decrypted and parsed (for search and for links). `keep(meta)` leaves notes out before they are
  // decrypted (the assistants' scope by folder).
  async allNotes(keep = () => true) {
    const v = await this.open();
    const metas = v.notes().filter(keep);
    await v.prefetch(metas.map((n) => n.id));
    const out = [];
    for (const m of metas) {
      let p = this.parsed.get(m.id);
      if (!p || p.mtime !== m.updated || p.path !== m.path) {
        const text = await v.read(m.id);
        p = parseNote({ id: m.id, path: m.path, text, created: m.created, updated: m.updated });
        this.parsed.set(m.id, p);
      }
      out.push(p);
    }
    // Nothing decrypted stays in memory for notes that are gone or left out.
    const kept = new Set(metas.map((m) => m.id));
    for (const id of [...this.parsed.keys()]) if (!kept.has(id)) this.parsed.delete(id);
    return out;
  }
}
