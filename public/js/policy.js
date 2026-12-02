// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Company rules: what a company's own copy of Snowlog allows (config.js → policy, docs/SELF_HOSTING.md). They shape
// what this copy offers; they are not a wall against someone who runs another copy, so the real limits stay on
// GitHub (who can create repositories, token policies) and on the managed computers.
//
//   policy: {
//     allowedOwners: ['acme'],   // owners (people or organizations) whose repositories can hold notes; [] = any
//     maxLockMinutes: 15,        // the longest lock a person can choose; 0 = up to the app's own limit (240)
//     localFolders: false,       // notes in a folder or in the browser, without GitHub
//     portable: false,           // the portable files (download links and building them from this copy)
//     backups: 'encrypted',      // 'all' | 'encrypted' (no unencrypted export) | 'none'
//     agentAccess: false,        // Snowlog's agent server for AI assistants
//   }

export const BACKUP_MODES = ['all', 'encrypted', 'none'];
export const MAX_LOCK_MINUTES = 240;

const OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

// The rules from config.js, always valid: anything missing or wrong falls back to what Snowlog allows by default.
// A bad owner name is an error (a typo there would quietly let everyone in, or no one).
export function policyOf(config) {
  const p = config?.policy && typeof config.policy === 'object' ? config.policy : {};
  const owners = Array.isArray(p.allowedOwners) ? p.allowedOwners.map((o) => String(o).trim()) : [];
  const bad = owners.find((o) => !OWNER_RE.test(o));
  if (bad !== undefined) throw new Error(`policy.allowedOwners: not a GitHub owner name: "${bad}"`);
  const max = Math.round(Number(p.maxLockMinutes));
  return {
    allowedOwners: [...new Set(owners.map((o) => o.toLowerCase()))],
    maxLockMinutes: max >= 1 && max < MAX_LOCK_MINUTES ? max : MAX_LOCK_MINUTES,
    localFolders: p.localFolders !== false,
    portable: p.portable !== false,
    backups: BACKUP_MODES.includes(p.backups) ? p.backups : 'all',
    agentAccess: p.agentAccess !== false,
  };
}

// Whether a repository's owner may hold notes. GitHub owner names ignore case.
export function ownerAllowed(policy, owner) {
  return !policy.allowedOwners.length || policy.allowedOwners.includes(String(owner || '').toLowerCase());
}

// The lock in force: what the person chose, never longer than the company allows.
export function lockMinutes(policy, wanted) {
  const n = Math.round(Number(wanted));
  return Math.min(n >= 1 ? n : 10, policy.maxLockMinutes);
}

// Whether the configured repository (the one proposed at sign-in) breaks the rules: a copy set up that way is wrong.
export function policyProblems(config) {
  const policy = policyOf(config);
  const out = [];
  if (config?.notesRepo?.owner && !ownerAllowed(policy, config.notesRepo.owner)) out.push('notesRepo.owner is not in policy.allowedOwners');
  if (lockMinutes(policy, config?.lockAfterMinutes) !== Math.round(Number(config?.lockAfterMinutes))) out.push('lockAfterMinutes is longer than policy.maxLockMinutes');
  return out;
}
