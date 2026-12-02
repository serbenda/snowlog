// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Front matter properties, written back keeping every other line as it was. Shared by the app's properties editor
// and the agent server's set_property tool.

export const PROP_KEY_RE = /^[A-Za-z0-9_][A-Za-z0-9_ -]{0,63}$/;
export const validKey = (key) => PROP_KEY_RE.test(String(key ?? '')) && !/\s$/.test(key);

export function yamlValue(v) {
  if (Array.isArray(v)) return `[${v.map((x) => yamlValue(x)).join(', ')}]`;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  const t = String(v).replace(/[\r\n]+/g, ' ').trim();
  return /^[\w][\w ./#@+-]*$/.test(t) && !/^(true|false|yes|no|null|~|-?\d+(\.\d+)?)$/i.test(t) ? t : JSON.stringify(t);
}

// Sets a front matter property (or removes it with value null), keeping the other lines as they are.
// Throws Error('bad_property') for a name that is not letters, digits, spaces, - and _.
export function setProperty(doc, key, value) {
  if (!validKey(key)) throw new Error('bad_property');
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

// The kind of editor a value gets: list, checkbox, number, date or text.
export function propertyKind(v) {
  if (Array.isArray(v)) return 'list';
  if (typeof v === 'boolean') return 'checkbox';
  const t = String(v ?? '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return 'date';
  if (/^-?\d+(\.\d+)?$/.test(t)) return 'number';
  return 'text';
}

// What an editor row holds, as the value to write: a list from "a, b", a number, true/false, or text. Empty → null.
export function propertyValue(kind, raw) {
  if (kind === 'checkbox') return !!raw;
  const t = String(raw ?? '').trim();
  if (!t) return kind === 'list' ? [] : null;
  if (kind === 'list') return t.split(',').map((x) => x.trim()).filter(Boolean);
  if (kind === 'number' && /^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  return t;
}

// Applies an edited list of rows ({ key, kind, value }) to a note: removed keys go, renamed ones move, changed ones
// are set. Returns the new text.
export function applyProperties(doc, before, rows) {
  let text = doc;
  const keep = new Set(rows.map((r) => r.key.toLowerCase()));
  for (const k of Object.keys(before || {})) if (!keep.has(k.toLowerCase())) text = setProperty(text, k, null);
  // Only what changed is written: untouched lines keep their own format (quotes, lists as "- item"…).
  const norm = (v) => JSON.stringify(Array.isArray(v) ? v.map(String) : (v == null || typeof v === 'boolean' ? v : String(v)));
  for (const r of rows) {
    const value = propertyValue(r.kind, r.value);
    if (Object.hasOwn(before || {}, r.key) && norm(before[r.key]) === norm(value)) continue;
    text = setProperty(text, r.key, value);
  }
  return text;
}
