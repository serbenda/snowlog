// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Quick capture: what is jotted down (or shared from another app) becomes a new note in the inbox folder, to be sorted
// later by hand or with the assistant's "process_inbox" prompt.

const pad = (n) => String(n).padStart(2, '0');
const stamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

// A title that is a valid note name: the first words, without the characters a path cannot hold.
export function captureTitle(s) {
  const clean = String(s || '').replace(/[\\/:*?"<>|#^[\]]+/g, ' ').replace(/\s+/g, ' ').trim();
  const chars = [...clean];
  if (chars.length <= 60) return clean;
  const cut = chars.slice(0, 60).join('');
  const space = cut.lastIndexOf(' ');
  return (space > 30 ? cut.slice(0, space) : cut).trim();
}

// { title, text, url } (what was typed, or what another app shared) → { name, body } for the new note.
export function captureNote({ title = '', text = '', url = '' } = {}, now = new Date()) {
  title = String(title || '').trim();
  text = String(text || '').replace(/\r\n?/g, '\n').trim();
  url = String(url || '').trim();
  // Some apps put the link inside the text: it is not repeated.
  const link = url && !text.includes(url) ? url : '';
  const firstLine = text.split('\n').find((l) => l.trim()) || '';
  let host = '';
  try { host = link ? new URL(link).hostname : ''; } catch { /* not a URL */ }
  const name = captureTitle(title || firstLine || host) || `Capture ${stamp(now).replace(':', '-')}`;
  const parts = [text, link].filter(Boolean);
  if (title && text && !firstLine.includes(title)) parts.unshift(`# ${title}`);
  const body = `---\ncaptured: ${stamp(now)}\n---\n${parts.join('\n\n')}\n`;
  return { name, body };
}

// What the service worker passes on from the system's share sheet: "#share=<JSON>" in the address. Only the page
// sees it (what follows # is never sent to a server). Returns { title, text, url } or null.
export function sharedFromHash(hash) {
  const m = /^#share=(.*)$/s.exec(hash || '');
  if (!m) return null;
  try {
    const v = JSON.parse(decodeURIComponent(m[1]));
    if (!v || typeof v !== 'object') return null;
    const out = {};
    for (const k of ['title', 'text', 'url']) out[k] = typeof v[k] === 'string' ? v[k].slice(0, 100000) : '';
    return out.title || out.text || out.url ? out : null;
  } catch {
    return null;
  }
}
