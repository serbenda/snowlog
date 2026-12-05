// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Passwords and tokens in a note, hidden from AI assistants (P26). The agent server (agent/ops.js) hands assistants
// the text with `[secret hidden #N]` in their place, and puts them back when an assistant's change is saved.
//
// What counts as a secret:
//   - well-known token shapes (GitHub, AWS, Slack, OpenAI and Anthropic, Google, Stripe, JWTs) and the password in
//     a URL (`https://user:password@host`);
//   - every line of a private key block (`-----BEGIN … PRIVATE KEY-----`, PGP's too) and of a ```secret block;
//   - the value of a line, property, JSON key or table cell named like one (`Password: …`, `api_key: …`,
//     `"token": …`, `| PIN | … |`), and the indented lines of a YAML block value (`password: |`);
//   - what the owner marks by hand: `%%secret …%%`;
//   - the text `[secret hidden #N]` itself, if a note has it, so it is never taken for one of ours.
// Every secret is within one line, so the hidden text has the same lines as the note (line numbers still match).
// Detection by pattern can miss a secret: what must never leave goes in a ```secret block or a note with `ai: false`.
//
// Putting them back (restoreSecrets) must tell an assistant nothing about a secret's value: where a secret may go
// depends only on the place and the kind of secret, never on its value (`allowedAt`).

const PH = (n) => `[secret hidden #${n}]`;
const REF = /\[secret hidden #(\d+)\]/g;

// Kinds: 'token' (hidden by its shape wherever it stands alone), 'url' (a URL's password), and hidden by its place:
// 'context' (after a label or in a block: any value), 'mark' (in %%secret …%%: no "%%" in it), 'cell' (a table cell:
// no "|" in it). A secret may go back where any value of its kind is hidden, so the answer never depends on the value.
// Every repetition is bounded, so no line can make a pattern slow.
const TOKENS = [
  /\b(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{22,255})\b/g, // GitHub
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, // AWS access key id
  /\bxox[abposr]-[A-Za-z0-9-]{10,300}/g, // Slack
  /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,300}/g, // OpenAI, Anthropic
  /\bAIza[0-9A-Za-z_-]{35}/g, // Google API key
  /\b[rs]k_live_[A-Za-z0-9]{20,300}\b/g, // Stripe
  /\beyJ[A-Za-z0-9_-]{8,2000}\.eyJ[A-Za-z0-9_-]{8,2000}\.[A-Za-z0-9_-]{8,2000}/g, // JWT
];
// The password in a URL: scheme://user:password@host
const URL_PASS = /\b[a-z][a-z0-9+.-]{0,30}:\/\/[^\s:@/]{1,200}:([^\s@/]{1,200})@/gi;
const URL_BEFORE = /\b[a-z][a-z0-9+.-]{0,30}:\/\/[^\s:@/]{1,200}:$/i;
// %%secret value%% (the owner's own mark)
const MARK = /%%secret[ \t]+(.+?)[ \t]*%%/gi;
const LABELS = [
  'password', 'passwd', 'pwd', 'passphrase', 'passcode', 'contraseña', 'contrasena', 'clave', 'mot de passe', 'senha',
  'passwort', 'kennwort', 'parola d\'ordine', '密码', 'パスワード',
  'token', 'access token', 'api key', 'api_key', 'api-key', 'apikey', 'secret', 'client secret', 'client_secret',
  'secret key', 'secret_key', 'private key', 'pin',
];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const LABEL_ALT = LABELS.map(esc).join('|');
// A line or property named like a secret: optional list marker, bold or quotes, up to a few words before the name,
// then : or =, then the value (the rest of the line, whatever it is).
const LABEL_RE = new RegExp(
  `^(\\s*(?:[-*+]\\s+|\\d+[.)]\\s+)?(?:\\*\\*|__)?(?:[^\\n:=#]{0,40}?[\\s_"'-])?["']?)(${LABEL_ALT})(["']?(?:\\*\\*|__)?\\s*[:=]\\s*(?:\\*\\*|__)?\\s*)(\\S.*)$`,
  'iu',
);
const CELL_LABEL = new RegExp(`^\\s*(?:\\*\\*|__)?(?:${LABEL_ALT})(?:\\*\\*|__)?\\s*$`, 'iu');
const KEY_BEGIN = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----/;
const KEY_END = /-----END [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----/;
const TABLE_RULE = /^\s*\|?\s*:?-{3,}/;

function labelled(line) {
  if (/^\s*[#|]/.test(line)) return null; // a heading or a table row
  const m = line.trimEnd().match(LABEL_RE);
  if (!m) return null;
  const value = m[4];
  if (/^(?:""|''),?$/.test(value)) return null;
  const start = m[1].length + m[2].length + m[3].length;
  return { range: [start, start + value.length], block: /^[|>][+-]?\d?$/.test(value) };
}

// A table row: the cell after one named like a secret (not in a header row).
function tableCells(line, next) {
  if (!/^\s*\|/.test(line) || TABLE_RULE.test(line) || TABLE_RULE.test(next || '')) return [];
  const cells = [];
  let at = line.indexOf('|') + 1;
  for (let end = line.indexOf('|', at); end !== -1; end = line.indexOf('|', at)) {
    cells.push([at, end]);
    at = end + 1;
  }
  const out = [];
  for (let i = 0; i + 1 < cells.length; i++) {
    if (!CELL_LABEL.test(line.slice(...cells[i]))) continue;
    const [a, b] = cells[i + 1];
    const raw = line.slice(a, b);
    const s = a + (raw.length - raw.trimStart().length);
    const e = a + raw.trimEnd().length;
    if (e > s) out.push([s, e]);
  }
  return out;
}

// [start, end, kind] of the secrets in one line, merged where they overlap (a merged one is 'context' if any part
// is). With `structural`, only what is hidden by its place (labels, blocks, marks), not by its shape.
function lineRanges(line, next, structural) {
  const r = [];
  if (!structural) {
    for (const re of TOKENS) for (const m of line.matchAll(re)) r.push([m.index, m.index + m[0].length, 'token']);
    for (const m of line.matchAll(URL_PASS)) {
      const at = m.index + m[0].length - 1 - m[1].length;
      r.push([at, at + m[1].length, 'url']);
    }
    for (const m of line.matchAll(REF)) r.push([m.index, m.index + m[0].length, 'token']);
  }
  for (const m of line.matchAll(MARK)) {
    const at = m.index + m[0].indexOf(m[1], '%%secret'.length);
    r.push([at, at + m[1].length, 'mark']);
  }
  const l = labelled(line);
  if (l && !l.block) r.push([...l.range, 'context']);
  for (const c of tableCells(line, next)) r.push([...c, 'cell']);
  r.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const out = [];
  for (const x of r) {
    const last = out[out.length - 1];
    if (last && x[0] < last[1]) {
      last[1] = Math.max(last[1], x[1]);
      last[2] = widest(last[2], x[2]);
    } else out.push([...x]);
  }
  return { ranges: out, block: Boolean(l?.block) };
}

// Two overlapping secrets merged into one: the kind that promises least about its value.
const RANK = { token: 0, url: 1, mark: 2, cell: 2, context: 3 };
const widest = (a, b) => (a === b ? a : RANK[a] === RANK[b] ? 'context' : RANK[a] > RANK[b] ? a : b);

const wholeLine = (line) => {
  const a = line.length - line.trimStart().length;
  const b = line.trimEnd().length;
  return b > a ? [[a, b, 'context']] : [];
};
const indentOf = (line) => line.length - line.trimStart().length;

// Where the secrets are: [start, end, kind] offsets in the whole text, in order.
function secretRanges(text, { structural = false } = {}) {
  const out = [];
  let fence = null; // the fence of a ```secret block we are in
  let key = false; // inside a private key block
  let yaml = -1; // inside a YAML block value: the indent of its key
  let at = 0;
  const lines = String(text ?? '').split('\n');
  lines.forEach((line, i) => {
    let ranges = [];
    if (yaml >= 0 && (!line.trim() || indentOf(line) > yaml)) {
      ranges = wholeLine(line);
    } else {
      yaml = -1;
      const f = line.match(/^\s*(`{3,}|~{3,})\s*([^\s`]*)\s*$/);
      if (fence) {
        if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !f[2]) fence = null;
        else ranges = wholeLine(line);
      } else if (f && f[2].toLowerCase() === 'secret') {
        fence = f[1];
      } else if (key) {
        if (KEY_END.test(line)) key = false;
        else ranges = wholeLine(line);
      } else if (KEY_BEGIN.test(line) && !KEY_END.test(line)) {
        key = true;
      } else {
        const res = lineRanges(line, lines[i + 1], structural);
        ranges = res.ranges;
        if (res.block) yaml = indentOf(line);
      }
    }
    for (const [a, b, kind] of ranges) out.push([at + a, at + b, kind]);
    at += line.length + 1;
  });
  return out;
}

// The note's text with every secret replaced by `[secret hidden #N]` (N from 1, in order), the secrets and their kinds.
export function hideSecrets(text) {
  const src = String(text ?? '');
  const secrets = [];
  const kinds = [];
  let out = '';
  let at = 0;
  for (const [a, b, kind] of secretRanges(src)) {
    secrets.push(src.slice(a, b));
    kinds.push(kind);
    out += src.slice(at, a) + PH(secrets.length);
    at = b;
  }
  return { text: out + src.slice(at), secrets, kinds };
}

// For each span (in order), the range that holds it, or null; both lists are sorted, so one pass.
function holders(ranges, spans) {
  let i = 0;
  return spans.map(([a, b]) => {
    while (i < ranges.length && ranges[i][1] < b) i += 1;
    return i < ranges.length && ranges[i][0] <= a && b <= ranges[i][1] ? ranges[i] : null;
  });
}
const STAND_IN = 'hidden'; // what stands for any secret when a place is judged

// Whether a secret of this kind may go here, judged without its value: a place that hides any value of its kind
// (after a label or in a block, anything; in a mark, what has no "%%"; in a cell, what has no "|"); for a token,
// anywhere it stands alone; for a URL's password, in a URL.
const FITS = { context: ['context'], mark: ['context', 'mark'], cell: ['context', 'cell'], token: ['context', 'mark', 'cell'], url: ['context'] };
function allowedAt(kind, place, before, after) {
  if (place && FITS[kind].includes(place)) return true;
  if (kind === 'token') return !/[A-Za-z0-9_-]$/.test(before) && !/^[A-Za-z0-9_-]/.test(after);
  if (kind === 'url') return URL_BEFORE.test(before.slice(-300)) && after.startsWith('@');
  return false;
}

// The text an assistant's change gives (`next`, a whole note, with `[secret hidden #N]` where secrets go), with each
// one put back from the note as it was (`before`). Throws `bad_secret_ref` for a number the note doesn't have, and
// `secret_moved` for one put where it would not stay hidden: nothing is written then. The answer depends only on
// where the assistant put it, never on the secret itself, so a refusal tells it nothing about a value.
export function restoreSecrets(next, before) {
  const text = String(next ?? '');
  if (!text.includes('[secret hidden #')) return text;
  const { secrets, kinds } = hideSecrets(before);
  const refs = [...text.matchAll(REF)];
  for (const m of refs) if (secrets[Number(m[1]) - 1] == null) throw new Error('bad_secret_ref');
  // The places, with a stand-in where each secret goes.
  let stand = '';
  let at = 0;
  const standAt = [];
  for (const m of refs) {
    stand += text.slice(at, m.index);
    standAt.push([stand.length, stand.length + STAND_IN.length]);
    stand += STAND_IN;
    at = m.index + m[0].length;
  }
  stand += text.slice(at);
  const places = holders(secretRanges(stand, { structural: true }), standAt);
  refs.forEach((m, k) => {
    const before = text.slice(Math.max(0, m.index - 300), m.index);
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 1);
    if (!allowedAt(kinds[Number(m[1]) - 1], places[k]?.[2], before, after)) throw new Error('secret_moved');
  });
  // The values themselves: each must be hidden where it went (always so in an allowed place; checked all the same).
  let out = '';
  at = 0;
  const placed = [];
  for (const m of refs) {
    const v = secrets[Number(m[1]) - 1];
    out += text.slice(at, m.index);
    placed.push([out.length, out.length + v.length]);
    out += v;
    at = m.index + m[0].length;
  }
  out += text.slice(at);
  if (holders(secretRanges(out), placed).includes(null)) throw new Error('secret_moved');
  return out;
}
