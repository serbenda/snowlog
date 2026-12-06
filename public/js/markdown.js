// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// A small, safe Markdown renderer.
// All text is escaped BEFORE formatting is applied, so no HTML from a note
// ever runs. Links only allow http(s), mailto and anchors.
//
// It supports what a vault uses day to day: frontmatter (properties),
// tables, callouts (> [!info]), tasks, #tags and [[note]] links, footnotes ([^1]),
// highlights (==text==) and block references (^id, [[Note#^id]], ![[Note#^id]]).

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeUrl(url) {
  const u = url.trim();
  return /^(https?:\/\/|mailto:|#)/i.test(u) ? u : null;
}

const EMBED_RE = /\.(png|jpe?g|gif|webp|avif|bmp|pdf|sketch)$/i;
const TAG_RE = /(^|[\s(])#([\p{L}_][\p{L}\p{N}_/-]*)/gu;

// Footnotes of the note being rendered: label → number (set by render, read by inline).
let FOOTNOTES = null;
const BLOCK_ID_RE = /\s\^([\w-]+)\s*$/;

// A line longer than this is shown as plain escaped text: the inline patterns are bounded, but a note of one
// 2 MB line still isn't worth formatting (audit 2026-12-05).
export const MAX_INLINE = 20000;

export function inline(raw) {
  raw = String(raw ?? '');
  if (raw.length > MAX_INLINE) return escapeHtml(raw);
  const slots = [];
  const keep = (html) => `\u0000${slots.push(html) - 1}\u0000`;
  // NUL marks the slots below: one typed into the note would be taken for a slot.
  let s = escapeHtml(raw.replace(/\u0000/g, ''));

  // Inline code: its content is not formatted.
  s = s.replace(/`([^`]+)`/g, (_, code) => keep(`<code>${code}</code>`));

  // "text ^id" at the end: the block's id, an invisible anchor that [[Note#^id]] scrolls to.
  s = s.replace(BLOCK_ID_RE, (_, id) => keep(`<span class="block-id" data-block="${id}"></span>`));

  // [^1]: a footnote reference, when the note defines it.
  s = s.replace(/\[\^([\w-]+)\]/g, (m, label) => {
    const n = FOOTNOTES?.get(label);
    return n ? keep(`<sup class="footnote-ref"><a href="#" data-fn="${label}">${n}</a></sup>`) : m;
  });

  // ![[Note#^id]]: one block of another note, filled in by the app.
  s = s.replace(/!\[\[([^\]|#]+)#\^([\w-]+)\]\]/g, (_, note, id) => keep(
    `<span class="embed-block" data-note="${note.trim()}" data-block="${id}">${note.trim()} › ${id}</span>`,
  ));

  // ![[photo.png]] and ![[photo.png|300]]: a placeholder the app fills with the decrypted attachment.
  s = s.replace(/!\[\[([^[\]|\n]{1,500})(?:\|([^[\]\n]{1,500}))?\]\]/g, (m, target, alias) => {
    const name = target.trim();
    if (!EMBED_RE.test(name)) return m.slice(1);
    const width = /^\d{1,4}$/.test((alias || '').trim()) ? ` data-width="${alias.trim()}"` : '';
    return keep(`<span class="embed" data-embed="${name}"${width}>${name}</span>`);
  });

  // [[Note]] and [[Note|alias]]
  s = s.replace(/\[\[([^[\]|\n]{1,500})(?:\|([^[\]\n]{1,500}))?\]\]/g, (_, target, alias) => keep(
    `<a class="internal-link" href="#" data-target="${target.trim()}">${(alias || target.replace(/#\^?/, ' › ')).trim()}</a>`,
  ));

  // [text](url)
  s = s.replace(/\[([^[\]\n]{1,1000})\]\(([^)\s]{1,2000})\)/g, (m, text, url) => {
    const ok = safeUrl(url);
    return ok ? keep(`<a class="external-link" href="${ok}" target="_blank" rel="noopener noreferrer">${text}</a>`) : text;
  });

  // #tag (does not mistake &#39; or the # of headings, which are followed by a space)
  s = s.replace(TAG_RE, (_, pre, tag) => `${pre}${keep(`<span class="tag" data-tag="${tag}">#${tag}</span>`)}`);

  s = s
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__(.+?)__/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<em>$2</em>')
    .replace(/(^|[^_\w])_([^_\s][^_]*?)_(?!\w)/g, '$1<em>$2</em>')
    .replace(/~~(.+?)~~/g, '<del>$1</del>')
    .replace(/==(.+?)==/g, '<mark>$1</mark>');

  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => slots[Number(i)]);
}

// ---------------------------------------------------------------------------
// Frontmatter (properties): simple YAML between two "---" lines at the start.
// It understands the common subset: key: value, lists with "- " and [a, b] lists.

function yamlScalar(v) {
  const t = v.trim();
  if (/^(['"]).*\1$/.test(t)) return t.slice(1, -1);
  if (t === 'true' || t === 'false') return t === 'true';
  if (t === '' || t === 'null' || t === '~') return null;
  return t;
}

export function parseFrontmatter(md) {
  const text = md.replace(/\r\n?/g, '\n');
  const m = text.match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  if (!m) return { data: null, body: text, lines: 0 };
  const data = {};
  let key = null;
  for (const line of m[1].split('\n')) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const item = line.match(/^\s+-\s*(.*)$/) || line.match(/^-\s+(.*)$/);
    if (item && key) {
      if (!Array.isArray(data[key])) data[key] = data[key] == null ? [] : [data[key]];
      const v = yamlScalar(item[1]);
      if (v != null) data[key].push(v);
      continue;
    }
    const kv = line.match(/^([^:\s][^:]*):(?:\s+(.*)|\s*)$/);
    if (!kv) continue;
    key = kv[1].trim();
    const raw = (kv[2] || '').trim();
    if (/^\[.*\]$/.test(raw)) {
      data[key] = raw.slice(1, -1).split(',').map(yamlScalar).filter((v) => v != null);
    } else {
      data[key] = yamlScalar(raw);
    }
  }
  return { data, body: text.slice(m[0].length), lines: m[0].split('\n').length - (m[0].endsWith('\n') ? 1 : 0) };
}

function renderProperties(data) {
  const tagChip = (t) => {
    const name = escapeHtml(String(t).replace(/^#/, ''));
    return `<span class="tag" data-tag="${name}">#${name}</span>`;
  };
  const rows = Object.entries(data).map(([k, v]) => {
    let value;
    const isTags = /^tags?$/i.test(k);
    if (isTags && typeof v === 'string') v = v.split(/[\s,]+/).filter(Boolean);
    if (Array.isArray(v)) {
      value = v.length
        ? v.map((x) => (isTags ? tagChip(x) : `<span class="pill">${inline(String(x))}</span>`)).join(' ')
        : '<span class="empty-value">empty</span>';
    } else if (typeof v === 'boolean') {
      value = `<input type="checkbox" disabled${v ? ' checked' : ''} aria-label="${v ? 'yes' : 'no'}">`;
    } else if (v == null) {
      value = '<span class="empty-value">empty</span>';
    } else {
      value = inline(String(v));
    }
    return `<div class="property"><dt>${escapeHtml(k)}</dt><dd>${value}</dd></div>`;
  });
  return `<dl class="properties" aria-label="Propiedades">${rows.join('')}</dl>`;
}

// ---------------------------------------------------------------------------
// Tablas

// A table's separator row (| --- | :-: |), checked cell by cell: the single pattern it replaced backtracked on long
// runs of spaces (seconds for a 100 KB line).
const SEP_CELL_RE = /^:?-+:?$/;
const SEP_RE = {
  test(line) {
    if (line.length > MAX_INLINE) return false;
    let t = line.trim();
    if (t.startsWith('|')) t = t.slice(1);
    if (t.endsWith('|')) t = t.slice(0, -1);
    const cells = t.split('|');
    return cells.length > 0 && cells.every((c) => SEP_CELL_RE.test(c.trim()));
  },
};

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  let code = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\' && s[i + 1] === '|') { cur += '|'; i += 1; continue; }
    if (ch === '`') code = !code;
    if (ch === '|' && !code) { cells.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

const isTableStart = (lines, i) => i + 1 < lines.length
  && lines[i].includes('|')
  && SEP_RE.test(lines[i + 1])
  && lines[i + 1].includes('-')
  && (lines[i + 1].includes('|') || lines[i].trim().startsWith('|'));

// A table shows at most this many columns: every body row gets a cell per header column, so a short note with a very
// wide header could otherwise produce tens of megabytes of HTML (audit review 2026-12-06).
const MAX_TABLE_COLS = 200;

// A heading line: [level, text] or null. The closing #s and spaces are trimmed in code: the single pattern that did
// it had three optional parts competing for the same spaces and took minutes on one long line.
export function headingOf(line) {
  const m = /^(#{1,6})[ \t]+(.*)$/.exec(line);
  if (!m) return null;
  // As before: trailing spaces, then any closing #s, then the spaces before them.
  let text = m[2].trimEnd();
  let end = text.length;
  while (end > 0 && text[end - 1] === '#') end -= 1;
  text = text.slice(0, end).trimEnd();
  return [m[1], text];
}

function renderTable(lines, start) {
  const head = splitRow(lines[start]).slice(0, MAX_TABLE_COLS);
  const aligns = splitRow(lines[start + 1]).map((c) => {
    const l = c.startsWith(':');
    const r = c.endsWith(':');
    return l && r ? 'center' : r ? 'right' : l ? 'left' : '';
  });
  let i = start + 2;
  const rows = [];
  while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
    rows.push(splitRow(lines[i]));
    i += 1;
  }
  const cell = (tag, text, c) => `<${tag}${aligns[c] ? ` class="align-${aligns[c]}"` : ''}>${inline(text || '')}</${tag}>`;
  const html = '<div class="table-wrap"><table>'
    + `<thead><tr>${head.map((t, c) => cell('th', t, c)).join('')}</tr></thead>`
    + `<tbody>${rows.map((r) => `<tr>${head.map((_, c) => cell('td', r[c], c)).join('')}</tr>`).join('')}</tbody>`
    + '</table></div>';
  return { html, next: i };
}

// ---------------------------------------------------------------------------
// Callouts: > [!type]+/- Optional title

const CALLOUT_KIND = {
  note: 'note',
  abstract: 'abstract', summary: 'abstract', tldr: 'abstract',
  info: 'info', todo: 'info',
  tip: 'tip', hint: 'tip', important: 'tip',
  success: 'success', check: 'success', done: 'success',
  question: 'question', help: 'question', faq: 'question',
  warning: 'warning', caution: 'warning', attention: 'warning',
  failure: 'danger', fail: 'danger', missing: 'danger', danger: 'danger', error: 'danger', bug: 'danger',
  example: 'example',
  quote: 'quote', cite: 'quote',
};

// Quotes inside quotes deeper than this are shown as escaped text: each level renders the next with render(), and
// a line of thousands of '>' would otherwise run out of stack (audit 2026-12-05).
const MAX_QUOTE_DEPTH = 20;
let QUOTE_DEPTH = 0;
function renderQuote(quoteLines) {
  if (QUOTE_DEPTH >= MAX_QUOTE_DEPTH) return `<blockquote><p>${escapeHtml(quoteLines.join('\n')).replace(/\n/g, '<br>')}</p></blockquote>`;
  QUOTE_DEPTH += 1;
  try {
    return renderQuoteBody(quoteLines);
  } finally {
    QUOTE_DEPTH -= 1;
  }
}
function renderQuoteBody(quoteLines) {
  const head = quoteLines[0].match(/^\[!([\w-]+)\]([+-]?)\s*(.*)$/);
  if (!head) return `<blockquote>${render(quoteLines.join('\n'))}</blockquote>`;
  const type = head[1].toLowerCase();
  const kind = CALLOUT_KIND[type] || 'note';
  const title = head[3].trim() || type.charAt(0).toUpperCase() + type.slice(1);
  const body = quoteLines.slice(1).join('\n');
  const content = body.trim() ? `<div class="callout-content">${render(body)}</div>` : '';
  const titleHtml = `<span class="callout-icon" aria-hidden="true"></span><span>${inline(title)}</span>`;
  if (head[2]) {
    return `<details class="callout" data-callout="${kind}"${head[2] === '+' ? ' open' : ''}>`
      + `<summary class="callout-title">${titleHtml}</summary>${content}</details>`;
  }
  return `<div class="callout" data-callout="${kind}"><div class="callout-title">${titleHtml}</div>${content}</div>`;
}

// ---------------------------------------------------------------------------

const LIST_RE = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;

// "[^label]: text" lines (outside code), with their indented continuation lines, taken out of the text.
const FOOTNOTE_DEF_RE = /^\[\^([\w-]+)\]:\s?(.*)$/;
function takeFootnotes(lines) {
  const defs = new Map();
  const rest = [];
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const f = lines[i].match(/^\s*(```|~~~)/);
    if (f) fence = fence === f[1] ? null : (fence || f[1]);
    const m = !fence && lines[i].match(FOOTNOTE_DEF_RE);
    if (!m) {
      rest.push(lines[i]);
      continue;
    }
    const body = [m[2]];
    while (i + 1 < lines.length && /^( {2,}|\t)\S/.test(lines[i + 1])) body.push(lines[++i].trim());
    if (!defs.has(m[1])) defs.set(m[1], body.join(' '));
  }
  return { defs, rest };
}

export function render(md, { frontmatter = false } = {}) {
  // Callouts and quotes render their inside with render(): only the outermost call deals with footnotes.
  if (FOOTNOTES) return renderBlocks(md, frontmatter);
  const { defs, rest } = takeFootnotes(md.replace(/\r\n?/g, '\n').split('\n'));
  // Numbered in the order they are first referenced.
  const order = [];
  for (const m of rest.join('\n').matchAll(/\[\^([\w-]+)\](?!:)/g)) if (defs.has(m[1]) && !order.includes(m[1])) order.push(m[1]);
  FOOTNOTES = new Map(order.map((label, i) => [label, i + 1]));
  try {
    const html = renderBlocks(rest.join('\n'), frontmatter);
    if (!order.length) return html;
    const items = order.map((label) => `<li data-fn-def="${label}">${inline(defs.get(label))} <a href="#" class="footnote-back" data-fn-ref="${label}" aria-label="↩">↩</a></li>`);
    return `${html}\n<section class="footnotes"><hr><ol>${items.join('')}</ol></section>`;
  } finally {
    FOOTNOTES = null;
  }
}

function renderBlocks(md, frontmatter) {
  let text = md.replace(/\r\n?/g, '\n');
  const out = [];
  if (frontmatter) {
    const fm = parseFrontmatter(text);
    if (fm.data && Object.keys(fm.data).length) out.push(renderProperties(fm.data));
    text = fm.body;
  }
  const lines = text.split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Code block
    // Any line that starts with ``` or ~~~ opens a block (```js title, ```{r}, ````…); the language is the info
    // string's first word. The same test as the one that ends a paragraph, so no line is left that neither takes.
    const open = line.match(/^\s*(```|~~~)(.*)$/);
    const fence = open && [open[0], open[1], (open[2].replace(/^[`~]+/, '').trim().match(/^[\w+-]*/) || [''])[0]];
    if (fence) {
      const body = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) {
        body.push(lines[i]);
        i += 1;
      }
      i += 1;
      const lang = fence[2] ? ` class="language-${escapeHtml(fence[2])}"` : '';
      out.push(`<pre><code${lang}>${escapeHtml(body.join('\n'))}</code></pre>`);
      continue;
    }

    if (!line.trim()) {
      i += 1;
      continue;
    }

    const h = headingOf(line);
    if (h) {
      out.push(`<h${h[0].length}>${inline(h[1])}</h${h[0].length}>`);
      i += 1;
      continue;
    }

    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push('<hr>');
      i += 1;
      continue;
    }

    if (/^\s*>/.test(line)) {
      const quote = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        quote.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      out.push(renderQuote(quote));
      continue;
    }

    if (isTableStart(lines, i)) {
      const t = renderTable(lines, i);
      out.push(t.html);
      i = t.next;
      continue;
    }

    if (LIST_RE.test(line)) {
      const items = [];
      while (i < lines.length && LIST_RE.test(lines[i])) {
        const [, indent, marker, itemText] = lines[i].match(LIST_RE);
        items.push({ indent: indent.replace(/\t/g, '    ').length, ordered: /\d/.test(marker), text: itemText });
        i += 1;
      }
      out.push(renderList(items));
      continue;
    }

    const para = [];
    while (
      i < lines.length
      && lines[i].trim()
      && !/^(#{1,6})\s/.test(lines[i])
      && !/^\s*(```|~~~)/.test(lines[i])
      && !/^\s*>/.test(lines[i])
      && !LIST_RE.test(lines[i])
      && !isTableStart(lines, i)
    ) {
      para.push(inline(lines[i]));
      i += 1;
    }
    // Every turn of the loop must use up at least one line (a line no rule takes is shown as text).
    if (!para.length) {
      para.push(inline(lines[i]));
      i += 1;
    }
    out.push(`<p>${para.join('<br>')}</p>`);
  }
  return out.join('\n');
}

function renderList(items) {
  // Levels come from the real indentation: 2 spaces, 4 spaces or tabs all work.
  let html = '';
  const stack = []; // [{ tag, indent }]
  for (const item of items) {
    while (stack.length > 1 && item.indent < stack[stack.length - 1].indent) {
      // In-between indentation: stays at the same level instead of opening another list.
      if (item.indent > stack[stack.length - 2].indent) {
        stack[stack.length - 1].indent = item.indent;
        break;
      }
      html += `</li></${stack.pop().tag}>`;
    }
    const top = stack[stack.length - 1];
    if (!top || item.indent > top.indent) {
      const tag = item.ordered ? 'ol' : 'ul';
      stack.push({ tag, indent: item.indent });
      html += `<${tag}>`;
    } else {
      html += '</li>';
    }
    const task = item.text.match(/^\[([ xX])\]\s*(.*)$/);
    if (task) {
      const done = task[1] !== ' ';
      html += `<li class="task${done ? ' done' : ''}"><input type="checkbox" disabled${done ? ' checked' : ''}><span class="task-text">${inline(task[2])}</span>`;
    } else {
      html += `<li>${inline(item.text)}`;
    }
  }
  while (stack.length) html += `</li></${stack.pop().tag}>`;
  return html;
}

// Headings for the outline panel (line numbers refer to the full text).
export function outline(md) {
  const text = md.replace(/\r\n?/g, '\n');
  const skip = parseFrontmatter(text).lines;
  const heads = [];
  let inCode = false;
  text.split('\n').forEach((line, n) => {
    if (n < skip) return;
    if (/^\s*(```|~~~)/.test(line)) inCode = !inCode;
    if (inCode) return;
    const h = headingOf(line);
    if (h) heads.push({ level: h[0].length, text: h[1].replace(BLOCK_ID_RE, '').replace(/[*_`=~]/g, ''), line: n });
  });
  return heads;
}

// Words, counted as word processors do: Chinese and Japanese characters (written without spaces) one by one.
const CJK_CHAR_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
export function wordCount(md) {
  const body = parseFrontmatter(md).body;
  const cjk = (body.match(CJK_CHAR_RE) || []).length;
  const words = body.replace(CJK_CHAR_RE, ' ').trim().match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu);
  return cjk + (words ? words.length : 0);
}

// The Markdown of the block marked "^id": its paragraph, list item or heading, without the marker. Null if none.
export function blockText(md, id) {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  const skip = parseFrontmatter(lines.join('\n')).lines;
  let fence = null;
  for (let i = skip; i < lines.length; i++) {
    const f = lines[i].match(/^\s*(```|~~~)/);
    if (f) fence = fence === f[1] ? null : (fence || f[1]);
    const m = !fence && lines[i].match(BLOCK_ID_RE);
    if (!m || m[1] !== id) continue;
    const line = lines[i].replace(BLOCK_ID_RE, '');
    // A list item or a heading is one line; a paragraph goes back to its first line.
    if (LIST_RE.test(line) || /^#{1,6}\s/.test(line)) return line.trim();
    let start = i;
    while (start > skip && lines[start - 1].trim() && !LIST_RE.test(lines[start - 1]) && !/^#{1,6}\s/.test(lines[start - 1])
      && !/^\s*(```|~~~|>)/.test(lines[start - 1])) start -= 1;
    return [...lines.slice(start, i), line].join('\n').trim();
  }
  return null;
}
