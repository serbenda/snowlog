// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Vault operations for agents and scripts: list, read, search, follow links and write.
// They reuse the app's modules, so they behave the same as the web app.
// Every write is a commit with the same message the app uses (no titles or paths).

import { normalizePath, baseName, parentPath, validName } from '../public/js/vault.js';
import { contentLines, toggleTaskLine, parseNote } from '../public/js/noteindex.js';
import { parseFrontmatter } from '../public/js/markdown.js';
import { setProperty as setProp } from '../public/js/properties.js';
import { rewriteLinks, linkChanges } from '../public/js/links.js';
import { parseQuery, runQuery, QueryError } from '../public/js/query.js';
import { searchNotes, tagCounts } from '../public/js/search.js';
import { applyTemplate, dailyPath, isoDate, parseIsoDate, DAILY_TEMPLATE } from '../public/js/templates.js';
import { aiScope, aiPathAllowed, aiFolderVisible, aiHiddenByNote } from '../public/js/aiscope.js';
import { hideSecrets, restoreSecrets } from '../public/js/secrets.js';
import { reviewsDue } from '../public/js/review.js';
import { SessionError } from './session.js';

const LINK_RE = /!?\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;

// Accepts “Folder/Note”, “Note”, “Note.md” and “[[Note]]”.
function cleanRef(ref) {
  const s = String(ref ?? '').trim().replace(/^\[\[|\]\]$/g, '').replace(/\|.*$/, '').replace(/#.*$/, '');
  return normalizePath(s.replace(/\.md$/i, ''));
}

function checkPath(p) {
  try {
    validName(p);
  } catch (e) {
    const why = { empty_name: 'the path is empty', name_too_long: 'the path is too long', bad_chars: 'the path has characters that are not allowed (\\ : * ? " < > | # ^ [ ])' };
    throw new SessionError(e.message, `That path cannot be used: ${why[e.message] || e.message}.`);
  }
}

// Result of a save: says whether a merge or a copy was needed because of a change on another device.
function saveInfo(v, res) {
  const out = {};
  if (res?.merged != null) out.merged = 'The note had changed on another device; both changes were combined.';
  if (res?.conflict) out.conflict = `The note had changed on another device on the same lines; the other version is in “${v.index.notes[res.conflict.id]?.path || res.conflict.path}”.`;
  return out;
}

// Target of a link: a note by full path or by name (as the app resolves it).
function resolveTarget(notes, target) {
  const t = target.trim().toLowerCase();
  return notes.find((n) => n.path.toLowerCase() === t) || notes.find((n) => n.name.toLowerCase() === t) || null;
}

// --- What the owner shares with assistants (Settings → Assistants; public/js/aiscope.js) ---
// Every tool goes through here: a note outside the scope is "not found", as if it didn't exist.

const NO_ACCESS = 'The owner shares no notes with assistants (Snowlog → Settings → Assistants).';
const notShared = () => new SessionError('not_shared', 'The owner does not share that place with assistants.');
const secretPath = (path) => hideSecrets(String(path || '')).secrets.length > 0;
const pathShared = (sc, path) => aiPathAllowed(sc, path) && !(sc.secrets && secretPath(path));

// The vault, the scope and the shared notes (decrypted and parsed).
function shared(s, opts) {
  return s.hold ? s.hold(() => sharedNow(s, opts)) : sharedNow(s, opts);
}

async function sharedNow(s, { refresh = false } = {}) {
  const v = await s.open({ refresh });
  const sc = aiScope(v.getSettings());
  if (sc.mode === 'none') throw new SessionError('no_access', NO_ACCESS);
  const notes = (await s.allNotes((m) => pathShared(sc, m.path))).filter((n) => !aiHiddenByNote(n.fm));
  return { v, sc, notes: sc.secrets ? notes.map(hiddenNote) : notes };
}

// Passwords and tokens (secrets.js): every tool reads, searches and queries the notes with them hidden, so an
// assistant can't even find one by searching for it. Writes put them back from the note as it was.
const hiddenCache = new WeakMap(); // the session's parsed note → the same with its secrets hidden
function hiddenNote(n) {
  let h = hiddenCache.get(n);
  if (!h) {
    const { text, secrets } = hideSecrets(n.text);
    h = secrets.length ? { ...parseNote({ id: n.id, path: n.path, text, created: n.ctime, updated: n.mtime }), secretsHidden: secrets.length } : n;
    hiddenCache.set(n, h);
  }
  return h;
}
const shownText = (sc, text) => (sc.secrets ? hideSecrets(text).text : text);
// A change to a note, made on the text as the assistant sees it and saved with the secrets put back: nothing the
// assistant does can depend on a value it can't see (finding a heading by guessing a secret in it, say).
const onShown = (sc, doc, change) => restore(sc, change(shownText(sc, doc)), doc);

function restore(sc, next, before) {
  if (!sc.secrets) return next;
  try {
    return restoreSecrets(next, before);
  } catch (e) {
    if (e.message === 'bad_secret_ref') throw new SessionError('bad_secret_ref', 'A “[secret hidden #N]” that the note does not have: hidden secrets can be kept where they are or moved, never made up. Nothing was written.');
    if (e.message === 'secret_moved') throw new SessionError('secret_moved', 'A hidden secret can only go where it is still hidden (after “Password:”, for example). Nothing was written.');
    throw e;
  }
}

// `sc` is the scope: with secret hiding on, a path that holds a secret is never looked up (nor named in an error).
function sharedFind(sc, notes, ref) {
  const p = cleanRef(ref);
  if (!p) throw new SessionError('bad_path', 'The note path is missing.');
  if (sc.secrets && secretPath(p)) throw notShared();
  const exact = notes.find((n) => n.path.toLowerCase() === p.toLowerCase());
  if (exact) return exact;
  const matches = notes.filter((n) => n.name.toLowerCase() === p.toLowerCase());
  if (matches.length > 1) {
    throw new SessionError('ambiguous', `More than one shared note is named “${p}”: ${matches.map((n) => n.path).sort().join(', ')}. Use the full path.`);
  }
  return matches[0] || null;
}

function sharedMust(sc, notes, ref) {
  const hit = sharedFind(sc, notes, ref);
  if (!hit) throw new SessionError('not_found', `The note “${cleanRef(ref)}” does not exist.`);
  return hit;
}

// Every list says how much it holds and how much it left out (by `limit`), with the answer's size in tokens (about
// one per four characters), so the assistant knows whether to ask for more.
function counted(out, returned, total) {
  const res = { ...out, returned, total, omitted: Math.max(0, total - returned), tokens: 0 };
  res.tokens = Math.ceil(JSON.stringify(res, null, 2).length / 4); // as the MCP server sends it
  return res;
}

// What a tool tells the assistant about its access: the mode, and the folders only when they are what it can see.
const accessInfo = (sc) => (sc.mode === 'only'
  ? { mode: 'only', folders: sc.folders.filter((path) => !(sc.secrets && secretPath(path))) }
  : { mode: sc.mode });

// Re-run immediately before every commit attempt, including after a 409 reload. The note can have moved, left the
// AI scope or gained `ai: false` while the operation was being prepared.
function writeGuard(v, { id = null, path = '', destination = '' } = {}) {
  return async (idx) => {
    const sc = aiScope(idx.settings);
    if (sc.mode === 'none') throw new SessionError('no_access', NO_ACCESS);
    const meta = id ? idx.notes?.[id] : null;
    if (id && !meta) throw new SessionError('not_found', 'The note was deleted on another device while this change was being saved. Nothing was written.');
    const target = meta?.path || path;
    if (!target || !pathShared(sc, target) || (destination && !pathShared(sc, destination))) throw notShared();
    if (meta) {
      const text = await v.read(id);
      if (aiHiddenByNote(parseFrontmatter(text).data || {})) throw notShared();
    }
  };
}

// --- Lectura ---

export async function status(s) {
  if (!s.unlocked) return { unlocked: false, reason: s.lockedReason };
  const v = await s.open();
  const ws = s.settings();
  const sc = aiScope(v.getSettings());
  const notes = sc.mode === 'none' ? [] : (await shared(s)).notes;
  const visibleNote = (path) => path && notes.some((note) => note.path.toLowerCase() === path.toLowerCase());
  const visibleFolder = (path) => path && aiFolderVisible(sc, path) && !(sc.secrets && secretPath(path));
  return {
    unlocked: true,
    access: accessInfo(sc),
    notes: notes.length,
    folders: sc.mode === 'none' ? 0 : v.index.folders.filter(visibleFolder).length,
    head: s.repo.head,
    ...(visibleFolder(ws.dailyFolder) ? { dailyFolder: ws.dailyFolder } : {}),
    ...(visibleFolder(ws.templatesFolder) ? { templatesFolder: ws.templatesFolder } : {}),
    ...(visibleNote(ws.home) ? { home: ws.home } : {}),
  };
}

export async function unlock(s) {
  await s.unlock();
  return status(s);
}

export function lock(s) {
  s.lock('manual');
  return { unlocked: false };
}

export async function listNotes(s, { folder = '', recursive = true } = {}) {
  const { v, sc, notes: all } = await shared(s);
  const f = normalizePath(folder || '');
  const prefix = f ? `${f.toLowerCase()}/` : '';
  const notes = all
    .filter((n) => !prefix || n.path.toLowerCase().startsWith(prefix))
    .filter((n) => recursive || parentPath(n.path).toLowerCase() === f.toLowerCase())
    .sort((a, b) => a.path.localeCompare(b.path, 'en'))
    .map((n) => ({ path: n.path, updated: n.mtime }));
  const folders = v.index.folders
    .filter((x) => aiFolderVisible(sc, x))
    .filter((x) => !(sc.secrets && secretPath(x)))
    .filter((x) => !prefix || x.toLowerCase().startsWith(prefix))
    .filter((x) => recursive || parentPath(x).toLowerCase() === f.toLowerCase())
    .sort((a, b) => a.localeCompare(b, 'en'));
  return counted({ folder: f, folders, notes }, notes.length, notes.length);
}

export async function readNote(s, { path }) {
  const { sc, notes } = await shared(s);
  const n = sharedMust(sc, notes, path);
  return { path: n.path, created: n.ctime, updated: n.mtime, text: n.text, ...(n.secretsHidden ? { secretsHidden: n.secretsHidden } : {}) };
}

export async function search(s, { query, limit = 20 }) {
  const { notes } = await shared(s);
  const res = searchNotes(notes, String(query || ''), { limit, perNote: 3 });
  const results = res.map((r) => ({ path: r.note.path, count: r.count, matches: r.matches.map((m) => ({ line: m.line + 1, text: m.text })) }));
  return counted({ results }, results.length, res.total || 0);
}

export async function listTags(s) {
  return { tags: tagCounts((await shared(s)).notes) };
}

export async function links(s, { path }) {
  const { notes } = await shared(s);
  const note = resolveTarget(notes, cleanRef(path));
  if (!note) throw new SessionError('not_found', `The note “${cleanRef(path)}” does not exist.`);
  const out = [];
  const seen = new Set();
  for (const { line, value } of contentLines(note.text)) {
    for (const m of value.replace(/`[^`]*`/g, '').matchAll(LINK_RE)) {
      const target = m[1].trim();
      const key = target.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const hit = resolveTarget(notes, target);
      out.push({ target, path: hit ? hit.path : null, line: line + 1 });
    }
  }
  return { path: note.path, links: out, unresolved: out.filter((l) => !l.path).length };
}

export async function backlinks(s, { path }) {
  const { notes } = await shared(s);
  const target = resolveTarget(notes, cleanRef(path));
  if (!target) throw new SessionError('not_found', `The note “${cleanRef(path)}” does not exist.`);
  const names = new Set([target.name.toLowerCase(), target.path.toLowerCase()]);
  const out = [];
  for (const n of notes) {
    if (n.id === target.id) continue;
    if (![...n.links].some((l) => names.has(l))) continue;
    const lines = [];
    for (const { line, value } of contentLines(n.text)) {
      const hits = [...value.replace(/`[^`]*`/g, '').matchAll(LINK_RE)].some((m) => names.has(m[1].trim().toLowerCase()));
      if (hits) lines.push({ line: line + 1, text: value.trim() });
    }
    out.push({ path: n.path, lines });
  }
  out.sort((a, b) => a.path.localeCompare(b.path, 'en'));
  return { path: target.path, backlinks: out };
}

// --- Escritura ---

// A template the assistant can see (a hidden one counts as missing).
// The templates folder is tried first, so a template is found even if a note elsewhere has the same name.
async function templateText(s, sc, v, notes, ref, fallback) {
  if (!ref) return fallback;
  const folder = normalizePath(s.settings().templatesFolder || '');
  const inFolder = folder ? `${folder}/${cleanRef(ref)}`.toLowerCase() : null;
  const t = (inFolder && notes.find((n) => n.path.toLowerCase() === inFolder)) || sharedFind(sc, notes, ref);
  if (!t) {
    if (fallback != null) return fallback;
    throw new SessionError('not_found', `The template “${cleanRef(ref)}” does not exist.`);
  }
  return v.read(t.id);
}

// A template filled in (title, date) on its text as the assistant sees it, with the template's secrets put back: a
// title can't push a secret out of the place that hides it.
const fillTemplate = (sc, tpl, vars) => onShown(sc, tpl, (t) => applyTemplate(t, vars));

export async function createNote(s, { path, text = '', template }) {
  const { v, sc, notes } = await shared(s, { refresh: true });
  const p = cleanRef(path);
  checkPath(p);
  if (!pathShared(sc, p)) throw notShared();
  const there = v.findByPath(p);
  if (there) throw notes.some((n) => n.id === there.id) ? new SessionError('exists', `The note “${p}” already exists.`) : notShared();
  let body = restore(sc, text, '');
  if (template) {
    const tpl = fillTemplate(sc, await templateText(s, sc, v, notes, template), { title: baseName(p), date: new Date() });
    body = body ? `${tpl.replace(/\s*$/, '')}\n\n${body}` : tpl;
  }
  await v.createNote(p, body, { guard: writeGuard(v, { path: p }) });
  await s.assertSaved();
  return { path: p, created: true };
}

export async function writeNote(s, { path, text, create = false }) {
  if (typeof text !== 'string') throw new SessionError('bad_text', 'The note text is missing.');
  const { v, sc, notes } = await shared(s, { refresh: true });
  const hit = sharedFind(sc, notes, path);
  if (!hit) {
    if (!create) throw new SessionError('not_found', `The note “${cleanRef(path)}” does not exist. Use create: true to create it.`);
    return createNote(s, { path, text });
  }
  const before = await v.read(hit.id); // also the base for merging if it changed on another device
  const res = await v.saveNote(hit.id, restore(sc, text, before), { guard: writeGuard(v, { id: hit.id }) });
  await s.assertSaved();
  return { path: hit.path, saved: true, ...saveInfo(v, res) };
}

// Where the `heading` section is: from its heading line to the next heading of the same or a higher level (its
// subsections included). Headings inside code blocks don't count.
function sectionRange(lines, heading) {
  const want = heading.replace(/^#+\s*/, '').trim().toLowerCase();
  const inCode = new Set();
  let fence = null;
  lines.forEach((l, i) => {
    const m = l.match(/^\s*(```|~~~)/);
    if (m) fence = fence === m[1] ? null : (fence || m[1]);
    else if (fence) inCode.add(i);
  });
  const headingAt = (i) => (!inCode.has(i) && lines[i].match(/^(#{1,6})\s+(.*?)\s*#*\s*$/)) || null;
  let start = -1;
  let level = 0;
  for (let i = 0; i < lines.length; i++) {
    const h = headingAt(i);
    if (h && h[2].trim().toLowerCase() === want) {
      start = i;
      level = h[1].length;
      break;
    }
  }
  if (start === -1) throw new SessionError('heading_not_found', `There is no heading “${heading}” in the note.`);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const h = headingAt(i);
    if (h && h[1].length <= level) {
      end = i;
      break;
    }
  }
  return { start, end };
}

// Appends text at the end of the note or at the end of the `heading` section.
export function appendText(doc, text, heading) {
  const add = text.replace(/\s+$/, '');
  if (!heading) {
    const base = doc.replace(/\s+$/, '');
    return base ? `${base}\n${add}\n` : `${add}\n`;
  }
  const lines = doc.split('\n');
  const { start, end } = sectionRange(lines, heading);
  let at = end;
  while (at > start + 1 && !lines[at - 1].trim()) at -= 1;
  const tail = lines.slice(end);
  const before = lines.slice(0, at);
  const sep = end < lines.length ? [''] : [];
  return [...before, add, ...sep, ...tail].join('\n').replace(/\n*$/, '\n');
}

// Replaces what is under the `heading` section (its heading line stays).
export function replaceSection(doc, heading, text) {
  const lines = doc.split('\n');
  const { start, end } = sectionRange(lines, heading);
  const body = text.replace(/^\n+|\s+$/g, '');
  const tail = lines.slice(end);
  return [...lines.slice(0, start + 1), ...(body ? [body] : []), ...(tail.length ? ['', ...tail] : [])].join('\n').replace(/\n*$/, '\n');
}

// Sets a front matter property (or removes it with value null), keeping the other lines as they are (properties.js).
export function setProperty(doc, key, value) {
  try {
    return setProp(doc, key, value);
  } catch (e) {
    if (e.message === 'bad_property') throw new SessionError('bad_property', 'Property names use letters, digits, spaces, - and _.');
    throw e;
  }
}

export async function appendNote(s, { path, text, heading, create = false }) {
  if (typeof text !== 'string' || !text.trim()) throw new SessionError('bad_text', 'The text to append is missing.');
  const { v, sc, notes } = await shared(s, { refresh: true });
  const hit = sharedFind(sc, notes, path);
  if (!hit) {
    if (!create || heading) throw new SessionError('not_found', `The note “${cleanRef(path)}” does not exist.`);
    return createNote(s, { path, text });
  }
  const doc = await v.read(hit.id);
  const res = await v.saveNote(hit.id, onShown(sc, doc, (t) => appendText(t, text, heading)), { guard: writeGuard(v, { id: hit.id }) });
  await s.assertSaved();
  return { path: hit.path, saved: true, ...saveInfo(v, res) };
}

// Daily note (`Daily/YYYY-MM-DD` per the settings), created from its template if it does not exist.
export async function dailyNote(s, { date, create = true } = {}) {
  const { v, sc, notes } = await shared(s, { refresh: true });
  const d = date ? parseIsoDate(String(date)) : new Date();
  if (!d) throw new SessionError('bad_date', 'The date must be YYYY-MM-DD.');
  const ws = s.settings();
  const p = dailyPath(ws.dailyFolder || '', d);
  if (!pathShared(sc, p)) throw notShared();
  const hit = v.findByPath(p);
  if (hit) {
    const seen = notes.find((n) => n.id === hit.id);
    if (!seen) throw notShared();
    return { path: p, created: false, text: seen.text };
  }
  if (!create) return { path: p, created: false, exists: false };
  const tpl = await templateText(s, sc, v, notes, ws.dailyTemplate || '', DAILY_TEMPLATE);
  const text = fillTemplate(sc, tpl, { title: isoDate(d), date: d });
  await v.createNote(p, text, { guard: writeGuard(v, { path: p }) });
  await s.assertSaved();
  return { path: p, created: true, text: shownText(sc, text) };
}

// --- The vault's helper (P19) ---

async function saveText(s, v, hit, text) {
  await v.read(hit.id);
  const res = await v.saveNote(hit.id, text, { guard: writeGuard(v, { id: hit.id }) });
  await s.assertSaved();
  return { path: hit.path, saved: true, ...saveInfo(v, res) };
}

export async function editSection(s, { path, heading, text }) {
  if (typeof text !== 'string') throw new SessionError('bad_text', 'The section text is missing.');
  if (!heading) throw new SessionError('bad_heading', 'The heading is missing.');
  const { v, sc, notes } = await shared(s, { refresh: true });
  const hit = sharedMust(sc, notes, path);
  const doc = await v.read(hit.id);
  return saveText(s, v, hit, onShown(sc, doc, (t) => replaceSection(t, heading, text)));
}

export async function setNoteProperty(s, { path, key, value = null }) {
  const { v, sc, notes } = await shared(s, { refresh: true });
  const hit = sharedMust(sc, notes, path);
  const doc = await v.read(hit.id);
  const next = onShown(sc, doc, (t) => setProperty(t, String(key ?? '').trim(), value));
  return { ...(await saveText(s, v, hit, next)), properties: parseFrontmatter(shownText(sc, next)).data || {} };
}

// Ticks (or unticks) a task, by its line number (1-based, as list_tasks and search give it) or by its text.
export async function toggleTask(s, { path, line, text, done = true }) {
  const { v, sc, notes } = await shared(s, { refresh: true });
  const hit = sharedMust(sc, notes, path);
  const doc = await v.read(hit.id);
  const n = parseNote({ id: hit.id, path: hit.path, text: shownText(sc, doc) });
  let task = null;
  if (Number.isInteger(line)) task = n.tasks.find((t) => t.line === line - 1);
  else if (typeof text === 'string' && text.trim()) {
    const want = text.trim().toLowerCase();
    const found = n.tasks.filter((t) => t.text.toLowerCase().includes(want));
    if (found.length > 1) throw new SessionError('ambiguous', `${found.length} tasks match; give the line instead.`);
    [task] = found;
  }
  if (!task) throw new SessionError('task_not_found', 'There is no such task in the note.');
  const next = toggleTaskLine(doc, task.line, Boolean(done));
  if (next === doc) return { path: hit.path, line: task.line + 1, done: Boolean(done), saved: false };
  return { ...(await saveText(s, v, hit, next)), line: task.line + 1, done: Boolean(done) };
}

// Tasks of the shared notes: open by default, optionally in one folder or note.
export async function listTasks(s, { folder = '', path, done = false, limit = 100 } = {}) {
  const { sc, notes } = await shared(s);
  const f = normalizePath(folder || '').toLowerCase();
  const pool = path ? [sharedMust(sc, notes, path)] : notes.filter((n) => !f || n.path.toLowerCase().startsWith(`${f}/`));
  const out = [];
  for (const n of pool) {
    for (const t of n.tasks) {
      if (t.empty || t.completed !== Boolean(done)) continue;
      out.push({ path: n.path, line: t.line + 1, text: t.text, done: t.completed });
    }
  }
  out.sort((a, b) => a.path.localeCompare(b.path, 'en') || a.line - b.line);
  const tasks = out.slice(0, limit);
  return counted({ tasks }, tasks.length, out.length);
}

// Moves or renames a note and rewrites the links that pointed to it in every note, as the app does. Links in notes
// that aren't shared are rewritten too, by this server, so they keep working: their text never reaches the assistant.
export async function moveNote(s, { path, to }) {
  const { v, sc, notes } = await shared(s, { refresh: true });
  const hit = sharedMust(sc, notes, path);
  const dest = cleanRef(to);
  checkPath(dest);
  if (!pathShared(sc, dest)) throw notShared();
  if (dest.toLowerCase() === hit.path.toLowerCase()) return { path: hit.path, moved: false };
  const there = v.findByPath(dest);
  if (there) throw notes.some((n) => n.id === there.id) ? new SessionError('exists', `The note “${dest}” already exists.`) : notShared();
  const allPaths = v.notes().map((n) => n.path);
  const from = hit.path;
  const changes = linkChanges([{ from, to: dest }], allPaths);
  // The links are worked out before anything moves. In a note the assistant can see, they are rewritten on the text
  // as it sees it and the secrets put back, so the new name can't push a secret out of the place that hides it
  // (that refuses the move, before anything is saved).
  const visible = new Set(notes.map((n) => n.id));
  const updates = [];
  for (const n of v.notes()) {
    const doc = await v.read(n.id);
    const next = visible.has(n.id) ? onShown(sc, doc, (t) => rewriteLinks(t, changes) ?? t) : rewriteLinks(doc, changes);
    if (next != null && next !== doc) updates.push({ id: n.id, text: next });
  }
  try {
    await v.moveNoteWithLinks(hit.id, dest, updates, { guard: writeGuard(v, { id: hit.id, destination: dest }) });
  } catch (e) {
    if (e.message === 'busy') throw new SessionError('busy', 'Another device changed a note that links here while the move was being saved. Nothing was moved: try again.');
    throw e;
  }
  await s.assertSaved();
  return { from, path: dest, moved: true, linksUpdatedIn: updates.filter((u) => visible.has(u.id)).length };
}

// Moves a note into the archive folder, keeping its folders (Projects/Old → Archive/Projects/Old).
export async function archiveNote(s, { path }) {
  const { sc, notes } = await shared(s);
  const hit = sharedMust(sc, notes, path);
  const archive = s.settings().archiveFolder || 'Archive';
  if (hit.path.toLowerCase().startsWith(`${archive.toLowerCase()}/`)) throw new SessionError('archived', 'That note is already archived.');
  return moveNote(s, { path: hit.path, to: `${archive}/${hit.path}` });
}

// A query in the app's language (TASK, LIST or TABLE … FROM … WHERE … SORT … LIMIT), over the shared notes.
export async function query(s, { query: src }) {
  const { notes } = await shared(s);
  let q;
  try {
    q = parseQuery(String(src || ''));
  } catch (e) {
    if (e instanceof QueryError) throw new SessionError('bad_query', e.message);
    throw e;
  }
  const res = runQuery(q, notes, { exclude: [s.settings().templatesFolder], now: new Date() });
  const val = (x) => (x && typeof x === 'object' && x.link ? x.link.path : Array.isArray(x) ? x.map(val) : x);
  if (res.type === 'TASK') {
    return counted({ type: 'TASK', count: res.count, groups: res.groups.map((g) => ({ key: g.key, path: g.note.path, tasks: g.tasks.map((t) => ({ line: t.line + 1, text: t.text, done: t.completed })) })) }, res.count, res.matched ?? res.count);
  }
  if (res.type === 'LIST') return counted({ type: 'LIST', count: res.count, notes: res.notes.map((n) => n.path) }, res.count, res.matched ?? res.count);
  return counted({ type: 'TABLE', count: res.count, headers: res.headers, rows: res.rows.map((r) => ({ path: r.note.path, values: r.values.map(val) })) }, res.count, res.matched ?? res.count);
}

// Notes nobody links to, links to notes that don't exist, and empty notes (among the shared ones).
export async function vaultHealth(s, { limit = 50 } = {}) {
  const { notes } = await shared(s);
  const ws = s.settings();
  const skip = [ws.templatesFolder, ws.dailyFolder].filter(Boolean).map((f) => `${f.toLowerCase()}/`);
  const linked = new Set();
  const unresolved = [];
  for (const n of notes) {
    for (const target of n.links) {
      const hit = resolveTarget(notes, target);
      if (hit) linked.add(hit.id);
      else unresolved.push({ from: n.path, target });
    }
  }
  const ordinary = (n) => !skip.some((f) => n.path.toLowerCase().startsWith(f)) && n.path.toLowerCase() !== String(ws.home || '').toLowerCase();
  const orphans = notes.filter((n) => ordinary(n) && !linked.has(n.id) && !n.links.size).map((n) => n.path).sort();
  const empty = notes.filter((n) => ordinary(n) && !(parseFrontmatter(n.text).body || '').trim()).map((n) => n.path).sort();
  // Notes whose review date has come (`review: YYYY-MM-DD`, with `review-reason`), the most overdue first.
  const tpls = ws.templatesFolder ? `${ws.templatesFolder.toLowerCase()}/` : null;
  const due = reviewsDue(notes.filter((n) => !tpls || !n.path.toLowerCase().startsWith(tpls)), new Date())
    .map((r) => ({ path: r.note.path, date: r.date, ...(r.reason ? { reason: r.reason } : {}), daysLate: r.daysLate }));
  const out = {
    reviewDue: due.slice(0, limit), reviewDueCount: due.length,
    orphans: orphans.slice(0, limit), orphanCount: orphans.length,
    unresolved: unresolved.slice(0, limit), unresolvedCount: unresolved.length,
    empty: empty.slice(0, limit), emptyCount: empty.length,
  };
  const lists = [out.reviewDue, out.orphans, out.unresolved, out.empty];
  return counted(out, lists.reduce((n, l) => n + l.length, 0), due.length + orphans.length + unresolved.length + empty.length);
}

export async function recentChanges(s, { days = 7, limit = 30 } = {}) {
  const { notes } = await shared(s);
  const since = Date.now() - Math.max(0, Number(days) || 0) * 86400000;
  const out = notes.filter((n) => Date.parse(n.mtime) >= since).sort((a, b) => b.mtime.localeCompare(a.mtime));
  const list = out.slice(0, limit).map((n) => ({ path: n.path, updated: n.mtime, created: n.ctime }));
  return counted({ days, notes: list }, list.length, out.length);
}

// The owner's instructions for assistants: a note (“Assistant” by default) that says how the vault is organized.
export async function assistantGuide(s) {
  const { sc, notes } = await shared(s);
  const name = s.settings().assistantNote || 'Assistant';
  const n = sharedFind(sc, notes, name);
  if (!n) return { exists: false, path: name, hint: `There is no “${name}” note shared with assistants. The owner can write one with how the vault is organized.` };
  return { exists: true, path: n.path, text: n.text };
}
