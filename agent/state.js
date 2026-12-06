// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// What the agent remembers about one clone between runs: the highest key epoch and index sequence it has opened.
// The app keeps the same two numbers in the browser; without them, someone who learned an old key could put back an
// older vault.json and index (both are in git history) and the agent would go on writing with that key.
//
// The numbers live outside the clone, in a folder of their own (`~/.config/snowlog-agent`, or `--state-dir`), so
// neither git nor an assistant that only works inside the clone can roll them back. A marker inside the clone's
// `.git` says the agent has opened it before: if the numbers are then missing, the session refuses to start instead
// of quietly trusting whatever the repository holds (see Session.unlock). Two numbers, no secrets.

import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { homedir } from 'node:os';

export const defaultStateDir = () => join(homedir(), '.config', 'snowlog-agent');
const whole = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);

export function fileState(cloneDir, { base = defaultStateDir() } = {}) {
  const key = createHash('sha256').update(cloneDir).digest('hex').slice(0, 32);
  const path = join(base, `${key}.json`);
  const marker = join(cloneDir, '.git', 'snowlog-agent-seen');
  let cur = null;
  const read = () => {
    try {
      const v = JSON.parse(readFileSync(path, 'utf8'));
      return { epoch: whole(v.epoch), seq: whole(v.seq) };
    } catch {
      return null;
    }
  };
  return {
    path,
    // { epoch, seq } as last kept, or null if nothing is kept.
    load() {
      cur = read();
      return cur ? { ...cur } : null;
    },
    // True if the agent has opened this clone before (so missing numbers mean they were lost or deleted).
    seenBefore: () => existsSync(marker),
    epoch: () => cur?.epoch ?? 0,
    seq: () => cur?.seq ?? 0,
    // Raises the kept numbers (never lowers them) and marks the clone as seen.
    save({ epoch = 0, seq = 0 }) {
      const next = { epoch: Math.max(cur?.epoch ?? 0, whole(epoch)), seq: Math.max(cur?.seq ?? 0, whole(seq)) };
      if (cur && next.epoch === cur.epoch && next.seq === cur.seq) return;
      mkdirSync(base, { recursive: true, mode: 0o700 });
      const tmp = `${path}.tmp`;
      writeFileSync(tmp, `${JSON.stringify(next)}\n`, { mode: 0o600 });
      renameSync(tmp, path);
      cur = next;
      try { writeFileSync(marker, 'This clone has been opened by the Snowlog agent (see agent/state.js).\n'); } catch { /* no .git: nothing to mark */ }
    },
    // Starts over: for when the owner deleted the numbers on purpose (`--reset-state`).
    reset() {
      rmSync(path, { force: true });
      rmSync(marker, { force: true });
      cur = null;
    },
  };
}

// The same, in memory: for tests and for runs with no clone.
export function memoryState() {
  let cur = null;
  let seen = false;
  return {
    path: null,
    load: () => (cur ? { ...cur } : null),
    seenBefore: () => seen,
    epoch: () => cur?.epoch ?? 0,
    seq: () => cur?.seq ?? 0,
    save({ epoch = 0, seq = 0 }) {
      cur = { epoch: Math.max(cur?.epoch ?? 0, whole(epoch)), seq: Math.max(cur?.seq ?? 0, whole(seq)) };
      seen = true;
    },
    reset() { cur = null; seen = false; },
    // Tests only: forget the numbers but not that the clone was seen.
    lose() { cur = null; },
  };
}
