// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Vault operations for agents and scripts: list, read, search, follow links and write.
// They reuse the app's modules, so they behave the same as the web app.
// Every write is a commit with the same message the app uses (no titles or paths).

import { normalizePath, baseName, parentPath, validName } from '../public/js/vault.js';
import { contentLines, toggleTaskLine, parseNote } from '../public/js/noteindex.js';
import { parseFrontmatter } from '../public/js/markdown.js';
import { rewriteLinks, linkChanges } from '../public/js/links.js';
import { parseQuery, runQuery, QueryError } from '../public/js/query.js';
import { searchNotes, tagCounts } from '../public/js/search.js';
import { applyTemplate, dailyPath, isoDate, parseIsoDate, DAILY_TEMPLATE } from '../public/js/templates.js';
import { aiScope, aiPathAllowed, aiFolderVisible, aiHiddenByNote } from '../public/js/aiscope.js';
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

// The vault, the scope and the shared notes (decrypted and parsed).
function shared(s, opts) {
  return s.hold ? s.hold(() => sharedNow(s, opts)) : sharedNow(s, opts);
}

async function sharedNow(s, { refresh = false } = {}) {
  const v = await s.open({ refresh });
  const sc = aiScope(v.getSettings());
  if (sc.mode === 'none') throw new SessionError('no_access', NO_ACCESS);
  const notes = (await s.allNotes((m) => aiPathAllowed(sc, m.path))).filter((n) => !aiHiddenByNote(n.fm));
  return { v, sc, notes };
}

function sharedFind(notes, ref) {
  const p = cleanRef(ref);
  if (!p) throw new SessionError('bad_path', 'The note path is missing.');
  return resolveTarget(notes, p);
}

function sharedMust(notes, ref) {
  const hit = sharedFind(notes, ref);
  if (!hit) throw new SessionError('not_found', `The note “${cleanRef(ref)}” does not exist.`);
  return hit;
}

// What a tool tells the assistant about its access: the mode, and the folders only when they are what it can see.
const accessInfo = (sc) => (sc.mode === 'only' ? { mode: 'only', folders: sc.folders } : { mode: sc.mode });

// --- Lectura ---

export async function status(s) {
  if (!s.unlocked) return { unlocked: false, reason: s.lockedReason };
  const v = await s.open();
  const ws = s.settings();
  const sc = aiScope(v.getSettings());
  const notes = sc.mode === 'none' ? [] : (await shared(s)).notes;
  return {
    unlocked: true,
    access: accessInfo(sc),
    notes: notes.length,
    folders: sc.mode === 'none' ? 0 : v.index.folders.filter((f) => aiFolderVisible(sc, f)).length,
    head: s.repo.head,
    dailyFolder: ws.dailyFolder,
    templatesFolder: ws.templatesFolder,
    home: ws.home,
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
    .filter((x) => !prefix || x.toLowerCase().startsWith(prefix))
    .filter((x) => recursive || parentPath(x).toLowerCase() === f.toLowerCase())
    .sort((a, b) => a.localeCompare(b, 'en'));
  return { folder: f, folders, notes };
}

export async function readNote(s, { path }) {
  const { notes } = await shared(s);
  const n = sharedMust(notes, path);
  return { path: n.path, created: n.ctime, updated: n.mtime, text: n.text };
}

export async function search(s, { query, limit = 20 }) {
  const { notes } = await shared(s);
  const res = searchNotes(notes, String(query || ''), { limit, perNote: 3 });
  return {
    total: res.total || 0,
    results: res.map((r) => ({ path: r.note.path, count: r.count, matches: r.matches.map((m) => ({ line: m.line + 1, text: m.text })) })),
  };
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
function templateText(s, notes, ref, fallback) {
  if (!ref) return fallback;
  const t = sharedFind(notes, ref) || sharedFind(notes, `${s.settings().templatesFolder}/${cleanRef(ref)}`);
  if (!t) {
    if (fallback != null) return fallback;
    throw new SessionError('not_found', `The template “${cleanRef(ref)}” does not exist.`);
  }
  return t.text;
}

export async function createNote(s, { path, text = '', template }) {
  const { v, sc, notes } = await shared(s, { refresh: true });
  const p = cleanRef(path);
  checkPath(p);
  if (!aiPathAllowed(sc, p)) throw notShared();
  const there = v.findByPath(p);
  if (there) throw notes.some((n) => n.id === there.id) ? new SessionError('exists', `The note “${p}” already exists.`) : notShared();
  let body = text;
  if (template) {
    const tpl = applyTemplate(templateText(s, notes, template), { title: baseName(p), date: new Date() });
    body = text ? `${tpl.replace(/\s*$/, '')}\n\n${text}` : tpl;
  }
  await v.createNote(p, body);
  s.assertSaved();
  return { path: p, created: true };
}

export async function writeNote(s, { path, text, create = false }) {
  if (typeof text !== 'string') throw new SessionError('bad_text', 'The note text is missing.');
  const { v, notes } = await shared(s, { refresh: true });
  const hit = sharedFind(notes, path);
  if (!hit) {
    if (!create) throw new SessionError('not_found', `The note “${cleanRef(path)}” does not exist. Use create: true to create it.`);
    return createNote(s, { path, text });
  }
  await v.read(hit.id); // base for merging if it changed on another device
  const res = await v.saveNote(hit.id, text);
  s.assertSaved();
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

const PROP_KEY_RE = /^[A-Za-z0-9_][A-Za-z0-9_ -]{0,63}$/;
const yamlValue = (v) => {
  if (Array.isArray(v)) return `[${v.map((x) => yamlValue(x)).join(', ')}]`;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  const t = String(v).replace(/[\r\n]+/g, ' ').trim();
  return /^[\w][\w ./#@+-]*$/.test(t) && !/^(true|false|yes|no|null|~|-?\d+(\.\d+)?)$/i.test(t) ? t : JSON.stringify(t);
};

// Sets a front matter property (or removes it with value null), keeping the other lines as they are.
export function setProperty(doc, key, value) {
  if (!PROP_KEY_RE.test(String(key ?? '')) || /\s$/.test(key)) throw new SessionError('bad_property', 'Property names use letters, digits, spaces, - and _.');
  const text = doc.replace(/\r\n?/g, '\n');
  const m = text.match(/^---\n([\s\S]*?)\n?---[ \t]*(?:\n|$)/);
  const lines = m ? (m[1] ? m[1].split('\n') : []) : [];
  const body = m ? text.slice(m[0].length) : text;
  // The line "key:" (any spaces before the colon), compared as text.
  const want = key.toLowerCase();
  const isKey = (l) => {
    const c = l.indexOf(':');
    return c > 0 && l.slice(0, c).trimEnd().toLowerCase() === want && !/^\s/.test(l);
  };
  const at = lines.findIndex(isKey);
  let endAt = at;
  if (at !== -1) while (endAt + 1 < lines.length && /^\s+-\s|^-\s/.test(lines[endAt + 1])) endAt += 1;
  const line = value == null ? [] : [`${key}: ${yamlValue(value)}`];
  if (at === -1) lines.push(...line);
  else lines.splice(at, endAt - at + 1, ...line);
  if (!lines.length) return body;
  return `---\n${lines.join('\n')}\n---\n${body}`;
}

export async function appendNote(s, { path, text, heading, create = false }) {
  if (typeof text !== 'string' || !text.trim()) throw new SessionError('bad_text', 'The text to append is missing.');
  const { v, notes } = await shared(s, { refresh: true });
  const hit = sharedFind(notes, path);
  if (!hit) {
    if (!create || heading) throw new SessionError('not_found', `The note “${cleanRef(path)}” does not exist.`);
    return createNote(s, { path, text });
  }
  const doc = await v.read(hit.id);
  const res = await v.saveNote(hit.id, appendText(doc, text, heading));
  s.assertSaved();
  return { path: hit.path, saved: true, ...saveInfo(v, res) };
}

// Daily note (`Daily/YYYY-MM-DD` per the settings), created from its template if it does not exist.
export async function dailyNote(s, { date, create = true } = {}) {
  const { v, sc, notes } = await shared(s, { refresh: true });
  const d = date ? parseIsoDate(String(date)) : new Date();
  if (!d) throw new SessionError('bad_date', 'The date must be YYYY-MM-DD.');
  const ws = s.settings();
  const p = dailyPath(ws.dailyFolder || '', d);
  if (!aiPathAllowed(sc, p)) throw notShared();
  const hit = v.findByPath(p);
  if (hit) {
    const seen = notes.find((n) => n.id === hit.id);
    if (!seen) throw notShared();
    return { path: p, created: false, text: seen.text };
  }
  if (!create) return { path: p, created: false, exists: false };
  const tpl = templateText(s, notes, ws.dailyTemplate || '', DAILY_TEMPLATE);
  const text = applyTemplate(tpl, { title: isoDate(d), date: d });
  await v.createNote(p, text);
  s.assertSaved();
  return { path: p, created: true, text };
}

// --- The vault's helper (P19) ---

async function saveText(s, v, hit, text) {
  await v.read(hit.id);
  const res = await v.saveNote(hit.id, text);
  s.assertSaved();
  return { path: hit.path, saved: true, ...saveInfo(v, res) };
}

export async function editSection(s, { path, heading, text }) {
  if (typeof text !== 'string') throw new SessionError('bad_text', 'The section text is missing.');
  if (!heading) throw new SessionError('bad_heading', 'The heading is missing.');
  const { v, notes } = await shared(s, { refresh: true });
  const hit = sharedMust(notes, path);
  return saveText(s, v, hit, replaceSection(await v.read(hit.id), heading, text));
}

export async function setNoteProperty(s, { path, key, value = null }) {
  const { v, notes } = await shared(s, { refresh: true });
  const hit = sharedMust(notes, path);
  const next = setProperty(await v.read(hit.id), String(key ?? '').trim(), value);
  return { ...(await saveText(s, v, hit, next)), properties: parseFrontmatter(next).data || {} };
}

// Ticks (or unticks) a task, by its line number (1-based, as list_tasks and search give it) or by its text.
export async function toggleTask(s, { path, line, text, done = true }) {
  const { v, notes } = await shared(s, { refresh: true });
  const hit = sharedMust(notes, path);
  const doc = await v.read(hit.id);
  const n = parseNote({ id: hit.id, path: hit.path, text: doc });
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
  const { notes } = await shared(s);
  const f = normalizePath(folder || '').toLowerCase();
  const pool = path ? [sharedMust(notes, path)] : notes.filter((n) => !f || n.path.toLowerCase().startsWith(`${f}/`));
  const out = [];
  for (const n of pool) {
    for (const t of n.tasks) {
      if (t.empty || t.completed !== Boolean(done)) continue;
      out.push({ path: n.path, line: t.line + 1, text: t.text, done: t.completed });
    }
  }
  out.sort((a, b) => a.path.localeCompare(b.path, 'en') || a.line - b.line);
  return { total: out.length, tasks: out.slice(0, limit) };
}

// Moves or renames a note and rewrites the links that pointed to it in every note, as the app does. Links in notes
// that aren't shared are rewritten too, by this server, so they keep working: their text never reaches the assistant.
export async function moveNote(s, { path, to }) {
  const { v, sc, notes } = await shared(s, { refresh: true });
  const hit = sharedMust(notes, path);
  const dest = cleanRef(to);
  checkPath(dest);
  if (!aiPathAllowed(sc, dest)) throw notShared();
  if (dest.toLowerCase() === hit.path.toLowerCase()) return { path: hit.path, moved: false };
  const there = v.findByPath(dest);
  if (there) throw notes.some((n) => n.id === there.id) ? new SessionError('exists', `The note “${dest}” already exists.`) : notShared();
  const allPaths = v.notes().map((n) => n.path);
  const from = hit.path;
  await v.renameNote(hit.id, dest);
  s.assertSaved();
  const changes = linkChanges([{ from, to: dest }], allPaths);
  const updates = [];
  for (const n of v.notes()) {
    const next = rewriteLinks(await v.read(n.id), changes);
    if (next != null) updates.push({ id: n.id, text: next });
  }
  if (updates.length) {
    await v.saveMany(updates, 'update links');
    s.assertSaved();
  }
  const visible = new Set(notes.map((n) => n.id));
  return { from, path: dest, moved: true, linksUpdatedIn: updates.filter((u) => visible.has(u.id)).length };
}

// Moves a note into the archive folder, keeping its folders (Projects/Old → Archive/Projects/Old).
export async function archiveNote(s, { path }) {
  const { notes } = await shared(s);
  const hit = sharedMust(notes, path);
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
    return { type: 'TASK', count: res.count, groups: res.groups.map((g) => ({ key: g.key, path: g.note.path, tasks: g.tasks.map((t) => ({ line: t.line + 1, text: t.text, done: t.completed })) })) };
  }
  if (res.type === 'LIST') return { type: 'LIST', count: res.count, notes: res.notes.map((n) => n.path) };
  return { type: 'TABLE', count: res.count, headers: res.headers, rows: res.rows.map((r) => ({ path: r.note.path, values: r.values.map(val) })) };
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
  return { orphans: orphans.slice(0, limit), orphanCount: orphans.length, unresolved: unresolved.slice(0, limit), unresolvedCount: unresolved.length, empty: empty.slice(0, limit) };
}

export async function recentChanges(s, { days = 7, limit = 30 } = {}) {
  const { notes } = await shared(s);
  const since = Date.now() - Math.max(0, Number(days) || 0) * 86400000;
  const out = notes.filter((n) => Date.parse(n.mtime) >= since).sort((a, b) => b.mtime.localeCompare(a.mtime));
  return { days, total: out.length, notes: out.slice(0, limit).map((n) => ({ path: n.path, updated: n.mtime, created: n.ctime })) };
}

// The owner's instructions for assistants: a note (“Assistant” by default) that says how the vault is organized.
export async function assistantGuide(s) {
  const { notes } = await shared(s);
  const name = s.settings().assistantNote || 'Assistant';
  const n = sharedFind(notes, name);
  if (!n) return { exists: false, path: name, hint: `There is no “${name}” note shared with assistants. The owner can write one with how the vault is organized.` };
  return { exists: true, path: n.path, text: n.text };
}
