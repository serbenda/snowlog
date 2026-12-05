// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// What AI assistants may see: chosen by the owner in Settings → Assistants, stored encrypted in the vault's
// settings (`ai`), and enforced by the agent server on the owner's computer (agent/ops.js), which is the only part
// that hands notes to an assistant. No assistant tool can change it.
//
//   settings.ai = { mode: 'all' | 'only' | 'none', folders: ['Private', 'Work/HR'], hideSecrets: false }
//     (`hideSecrets` is only stored when the owner turns it off: on by default)
//     all:  every note except those in `folders` (the default)
//     only: only the notes in `folders`
//     none: nothing
//   A note whose properties say `ai: false` (or no, off, private) is never shown, whatever the mode.
//   Passwords and tokens in what is shown are hidden (secrets.js) unless `hideSecrets` is false.

export const AI_MODES = ['all', 'only', 'none'];

const clean = (f) => String(f ?? '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/');

// The scope from the settings, always valid: unknown values fall back to the default.
export function aiScope(settings) {
  const ai = settings?.ai && typeof settings.ai === 'object' ? settings.ai : {};
  const mode = AI_MODES.includes(ai.mode) ? ai.mode : 'all';
  const folders = [...new Set((Array.isArray(ai.folders) ? ai.folders : []).map(clean).filter(Boolean))];
  return { mode, folders, secrets: ai.hideSecrets !== false };
}

const inFolder = (path, folder) => {
  const p = path.toLowerCase();
  const f = folder.toLowerCase();
  return p === f || p.startsWith(`${f}/`);
};

// Whether a path (a note's or a folder's) is shared by its folder alone.
export function aiPathAllowed(scope, path) {
  const p = clean(path);
  if (scope.mode === 'none') return false;
  const listed = scope.folders.some((f) => inFolder(p, f));
  return scope.mode === 'only' ? listed : !listed;
}

// Whether a folder can be shown: allowed itself, or (mode "only") on the way to an allowed one.
export function aiFolderVisible(scope, folder) {
  if (aiPathAllowed(scope, folder)) return true;
  const f = clean(folder);
  return scope.mode === 'only' && scope.folders.some((x) => inFolder(x, f));
}

// A note's own properties can hide it.
export function aiHiddenByNote(fm) {
  const v = fm?.ai;
  if (v === false) return true;
  return typeof v === 'string' && ['false', 'no', 'off', 'private', 'never'].includes(v.trim().toLowerCase());
}

export function aiNoteVisible(scope, path, fm) {
  return aiPathAllowed(scope, path) && !aiHiddenByNote(fm);
}
