// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');

test('a drawing stays dirty, and its encrypted pending copy stays, until the latest save succeeds', () => {
  const save = app.slice(app.indexOf('function saveDrawing()'), app.indexOf('// Combines two versions of a drawing'));
  assert.match(save, /if \(D\.id === id && D\.generation === generation\) \{\s*D\.dirty = false;\s*try \{ await vault\.clearPendingDrawing/);
  assert.doesNotMatch(save, /D\.dirty = false;[\s\S]*if \(D\.id === id && D\.generation === generation\)/);
});

test('locking stores drawing bytes before it waits for the network save', () => {
  const lock = app.slice(app.indexOf('async function lock('), app.indexOf('function keyChanged'));
  assert.ok(lock.indexOf('vault.storePendingDrawing(D.id, bytes)') < lock.indexOf('saveNow().then('));
  assert.match(app, /function afterVaultOpened\(\)[\s\S]*offerPendingDrawing\(\)/);
});

test('a drawing save already queued for the same state is not queued again, and reads the scene when it runs', () => {
  const save = app.slice(app.indexOf('function saveDrawing()'), app.indexOf('// Combines two versions of a drawing'));
  assert.match(save, /if \(D\.queued === D\.generation\) return D\.saving;/);
  const step = save.slice(save.indexOf('D.saving = D.saving'), save.indexOf('vault.saveFile('));
  assert.match(step, /if \(!D\.dirty\) return \{ skipped: true \};/);
  assert.match(step, /scene = D\.editor\.getScene\(\);/);
  // Serialized exactly once per save generation (P29): a single drawingBytes(scene) in the step, none synchronously.
  assert.match(step, /bytes = drawingBytes\(scene\);/);
  assert.doesNotMatch(save.slice(0, save.indexOf('D.saving = D.saving')), /drawingBytes\(/);
  // Merged while drawing on: the merge is folded into the editor, so the next save keeps it.
  assert.match(save, /D\.dirty\s*\? mergeDrawing\(bytes,/);
});

// The drawing engine refuses to write a drawing past the format's limits (serializeScene throws over_limits): no
// caller lets that escape, a save that hits it is a failed save that keeps the change, and an import is refused.
test('a drawing past the format\'s limits is a failed save that keeps the change, never an uncaught error', () => {
  const save = app.slice(app.indexOf('function saveDrawing()'), app.indexOf('// Combines two versions of a drawing'));
  // Every serialization goes through drawing.js; the engine's serializeScene and mergeScenes are not called here.
  assert.doesNotMatch(app, /serializeSketch|mergeSketch|serializeScene|mergeScenes/);
  // Fail fast synchronously, without serializing: the limit is checked with drawingLimit (overLimits), nothing queued.
  assert.match(save, /const over = drawingLimit\(scene\);\s*if \(over\) \{[\s\S]*?drawingSaveFailed\(overLimitsError\(over\)\);\s*return D\.saving;\s*\}/);
  assert.ok(save.indexOf('drawingSaveFailed(overLimitsError(over))') < save.indexOf('D.queued = D.generation;'));
  // The one inside the chain rejects into the chain's catch, which keeps the drawing dirty and says so.
  assert.match(save, /\.catch\(\(e\) => \{\s*if \(D\.id === id\) \{\s*D\.dirty = true;/);
  const failed = app.slice(app.indexOf('function drawingSaveFailed('), app.indexOf('// Drawings as "notes" for search'));
  assert.match(failed, /D\.dirty = true;/);
  assert.match(failed, /notice\(trf\('The drawing could not be saved: \{error\}'/);
  assert.match(app, /over_limits: 'It goes past what a drawing can hold/);
  // Locking and closing keep what they can and go on.
  const lock = app.slice(app.indexOf('async function lock('), app.indexOf('function keyChanged'));
  assert.match(lock, /try \{[^}]*const bytes = drawingBytes\(D\.editor\.getScene\(\)\);/);
  const close = app.slice(app.indexOf('async function closeDrawing()'), app.indexOf('async function offerPendingDrawing()'));
  assert.match(close, /try \{ await S\.vault\.storePendingDrawing\(D\.id, drawingBytes\(D\.editor\.getScene\(\)\)\); \} catch/);
  // Every other drawingBytes call is inside a try (or a promise chain that catches).
  const attach = app.slice(app.indexOf('async function attachFiles('), app.indexOf('async function deleteAttachment('));
  assert.match(attach, /try \{[\s\S]*data = importDrawing\(data\);[\s\S]*\} catch \(e\) \{\s*notice\(trf\('“\{name\}” could not be attached: \{error\}'/);
});

test('a merge past the limits keeps the other version apart, also when it is folded into the open drawing', () => {
  const save = app.slice(app.indexOf('function saveDrawing()'), app.indexOf('// Combines two versions of a drawing'));
  // Folded while drawing on: the editor keeps its drawing and the merged version is stored as a copy beside it.
  assert.match(save, /if \(!fold\.limit\) D\.editor\.setScene\(/);
  assert.match(save, /if \(fold\?\.limit\) \{[\s\S]*const copy = \(\) => vault\.addFile\(parentPath\(path\), `\$\{conflictName\(/);
  // If the copy can't be stored (tried twice), the next save keeps the stored version as a copy (rebaseFile).
  assert.match(save, /apart = await copy\(\);\s*\} catch \{\s*try \{\s*apart = await copy\(\);\s*\} catch \{\s*vault\.rebaseFile\(id, bytes\);/);
  // The limit comes from this save's own result (the vault sets it per attempt), not from a variable kept across.
  assert.match(save, /\} else if \(apart \|\| res\?\.conflict\?\.limit\) \{/);
  assert.doesNotMatch(save, /let limit\b/);
  // Two copies at once (a clash, then a fold past the limits): the notice names both.
  assert.match(save, /if \(apart && res\?\.conflict\) \{[\s\S]*?the other versions are in “\{name\}” and “\{other\}”/);
  // A pending drawing retried after unlocking uses the over-limits notice too.
  const offer = app.slice(app.indexOf('async function offerPendingDrawing()'), app.indexOf('// A new drawing (empty, or from'));
  assert.match(offer, /if \(res\.conflict\?\.limit\) notice\(trf\('With the changes made elsewhere, this drawing would go past what a drawing can hold/);
});

test('opening a drawing: a failed read opens no editor, and one already past the limits opens read-only', () => {
  const open = app.slice(app.indexOf('async function openDrawing('), app.indexOf('function scheduleDrawingSave()'));
  // The read fails: an error in the box and a return, before any createSketch (an empty editable scene would let the
  // first stroke save over the real drawing).
  const failed = open.slice(open.indexOf('} catch (e) {'), open.indexOf('D.editor = createSketch('));
  assert.match(failed, /box\.replaceChildren\(h\('p', \{ class: 'error-text drawing-error', role: 'alert' \}, text\)\);\s*return;/);
  assert.doesNotMatch(open, /emptySketch\(\)/);
  // Cut on opening (loadDrawing's `lost`): read-only, with a notice.
  assert.match(open, /loaded = loadDrawing\(await S\.vault\.readFile\(id\)\);/);
  assert.match(open, /const readOnly = !!loaded\.lost;/);
  assert.match(open, /createSketch\(box, \{\s*scene: loaded\.scene,\s*readOnly,/);
  // A picture lost by its type or damage says so, not the limits — now via the persistent read-only banner (P29).
  assert.match(open, /const reason = loaded\.lost === 'picture_type'\s*\?\s*tr\('This drawing has a picture that is not a PNG, JPEG, GIF or WebP/);
  assert.match(open, /box\.append\(h\('div', \{ class: 'drawing-banner', role: 'status' \}/);
  assert.match(app, /bad_picture: 'It has a picture that is not a PNG, JPEG, GIF or WebP, or is damaged: it would be lost\.'/);
  // Closing a drawing that has no editor (it could not be read) still lets go of its pane and its row.
  const close = app.slice(app.indexOf('async function closeDrawing()'), app.indexOf('async function offerPendingDrawing()'));
  assert.match(close, /if \(!D\.editor\) \{[\s\S]*?if \(D\.id\) \{\s*D\.id = null;[\s\S]*?\$\('drawing'\)\.hidden = true;\s*renderTree\(\);\s*\}\s*return;\s*\}/);
});

test('renewing the recovery code uploads what is being written before rotating, solo and shared', () => {
  const renew = app.slice(app.indexOf('async function renewRecoveryModal()'), app.indexOf('// --- What assistants changed'));
  const saved = renew.indexOf('await saveNow();');
  assert.ok(saved > 0);
  assert.ok(saved < renew.indexOf('Share.renewSharedRecovery('));
  assert.ok(saved < renew.indexOf('S.vault.rotate('));
});

test('locking tells the person before wiping a note that could be neither saved nor stored', () => {
  const lock = app.slice(app.indexOf('async function lock('), app.indexOf('function keyChanged'));
  assert.match(lock, /vault\.queue\(id, text\)\.then\(\(\) => true, \(\) => false\)/);
  assert.match(lock, /if \(!stored && !\(await lockLosingChanges\(/);
  assert.ok(lock.indexOf('lockLosingChanges(') < lock.indexOf('wipe()'));
});

test('signing out wipes the key even if the local cache cannot be cleared', () => {
  const out = app.slice(app.indexOf('async function logout()'), app.indexOf('function trackActivity()'));
  assert.match(out, /try \{\s*await noteCache\(\)\.clear\(\);\s*\} catch \{[^}]*\} finally \{\s*wipe\(\);\s*\}/);
});

// ---------------------------------------------------------------------------
// P29 release-readiness (part A): accessibility, usability, responsive, performance in Snowlog's own code.

test('P29: a modal traps Tab, makes the background inert, and releases both when the last one closes', () => {
  const m = app.slice(app.indexOf('const modalStack = [];'), app.indexOf('function promptModal('));
  // Inert + aria-hidden on #app and #lock while a modal is open.
  assert.match(m, /setAttribute\('inert', ''\); el\.setAttribute\('aria-hidden', 'true'\)/);
  assert.match(m, /for \(const el of \[\$\('app'\), \$\('lock'\)\]\)/);
  // The background is made inert when the first modal opens, and released only when the stack empties (length 0).
  assert.match(m, /if \(modalStack\.length === 0\) \{/);
  assert.match(m, /document\.addEventListener\('keydown', onModalKey, true\);/);
  assert.match(m, /setBackgroundInert\(true\);/);
  assert.match(m, /document\.removeEventListener\('keydown', onModalKey, true\);/);
  assert.match(m, /setBackgroundInert\(false\);/);
  // Tab cycles at the edges, and focus is pulled back in if it ever leaves.
  assert.match(m, /if \(ev\.key !== 'Tab'\) return;/);
  assert.match(m, /if \(ev\.shiftKey && active === first\) \{ ev\.preventDefault\(\); last\.focus\(\); \}/);
  assert.match(m, /else if \(!ev\.shiftKey && active === last\) \{ ev\.preventDefault\(\); first\.focus\(\); \}/);
  // Escape and focus restore stay.
  assert.match(m, /if \(ev\.key === 'Escape'\) \{ ev\.stopPropagation\(\); topModal\(\)\.close\(null\);/);
  assert.match(m, /if \(entry\.prevFocus && entry\.prevFocus\.focus\) entry\.prevFocus\.focus\(\);/);
});

// P29 (part B, Codex finding 1): modals share one #modal-root, so they must form a stack and never orphan the one
// beneath. close() settles each modal exactly once and only releases the background inert at depth 0; the lock/
// sign-out wipe tears every open modal down through closeAllModals, so no path can leave the UI permanently inert.
test('P29: modals are a stack and the lock/sign-out wipe closes all of them (no stuck inert)', () => {
  const m = app.slice(app.indexOf('const modalStack = [];'), app.indexOf('function promptModal('));
  // close() settles once (guard against a double close), pops its entry, and restores the modal beneath.
  assert.match(m, /if \(entry\.settled\) return;/);
  assert.match(m, /entry\.settled = true;/);
  assert.match(m, /if \(idx !== -1\) modalStack\.splice\(idx, 1\);/);
  assert.match(m, /showTopModal\(\);/); // puts the modal beneath back in the DOM (or clears the root at depth 0)
  // closeAllModals tears every open modal down (used by wipe), and wipe() calls it.
  assert.match(m, /while \(modalStack\.length\) topModal\(\)\.close\(null\);/);
  const wipe = app.slice(app.indexOf('function wipe()'), app.indexOf('const LOCK_SAVE_WAIT'));
  assert.match(wipe, /closeAllModals\(\);/);
});

test('P29: a closed sidebar is made inert (leaves the tab order and the a11y tree) and its toggle says so', () => {
  const s = app.slice(app.indexOf('function syncPanels()'), app.indexOf('function togglePanel('));
  assert.match(s, /el\.toggleAttribute\('inert', !open\)/);
  assert.match(s, /el\.setAttribute\('aria-hidden', 'true'\)/);
  assert.match(s, /toggle-left"\]'\)\) btn\.setAttribute\('aria-expanded', String\(leftOpen\)\)/);
  assert.match(s, /toggle-right"\]'\)\) btn\.setAttribute\('aria-expanded', String\(rightOpen\)\)/);
  // togglePanel and closeMobilePanels keep the inert state in step, and opening a drawer takes focus.
  const toggle = app.slice(app.indexOf('function togglePanel('), app.indexOf('function noteMenu('));
  assert.match(toggle, /syncPanels\(\);/);
  assert.match(toggle, /if \(open\) \(\$\(side\)\)\.querySelector\(FOCUSABLE\)\?\.focus\(\)/);
});

test('P29: the dark danger button and form borders use the higher-contrast tokens', () => {
  const css = readFileSync(new URL('../public/css/app.css', import.meta.url), 'utf8');
  assert.match(css, /--danger-strong: #c0392b;/);        // dark theme filled-button red (≥4.5:1 with white)
  assert.match(css, /\.btn\.danger \{ background: var\(--danger-strong\); border-color: var\(--danger-strong\); color: #fff; \}/);
  assert.match(css, /--field-border: #727680;/);         // dark form-control border (≥3:1)
  assert.match(css, /\.input \{[\s\S]*?border: 1px solid var\(--field-border\);/);
  assert.match(css, /\.btn \{[\s\S]*?border: 1px solid var\(--field-border\);/);
  // The suppressed menu outline is replaced by a real :focus-visible ring.
  assert.match(css, /\.menu-item:focus-visible \{ outline: 2px solid var\(--accent\)/);
  assert.doesNotMatch(css, /\.menu-item:hover, \.menu-item:focus \{ background: var\(--hover\); outline: none; \}/);
});

test('P29: tree, tabs and menus carry full keyboard models (roving tabindex, arrows, Home/End, Left/Right)', () => {
  const setup = app.slice(app.indexOf('function setupTree()'), app.indexOf('function rowMenu('));
  // Roving: one row tabbable, arrows move it; Left collapses/goes to parent, Right expands/first child.
  assert.match(setup, /for \(const x of tree\.querySelectorAll\('\.tree-row'\)\) x\.tabIndex = -1;\s*r\.tabIndex = 0;/);
  assert.match(setup, /ev\.key === 'Home'[\s\S]*?focusRow\(rows\[0\]\)/);
  assert.match(setup, /ev\.key === 'End'[\s\S]*?focusRow\(rows\[rows\.length - 1\]\)/);
  assert.match(setup, /ev\.key === 'ArrowRight'[\s\S]*?!S\.expanded\.has\(row\.dataset\.folder\)[\s\S]*?toggleFolder/);
  assert.match(setup, /ev\.key === 'ArrowLeft'[\s\S]*?S\.expanded\.has\(row\.dataset\.folder\)[\s\S]*?toggleFolder/);
  // renderTree leaves exactly one tab stop (the active row, else the first).
  const render = app.slice(app.indexOf('function renderTree()'), app.indexOf('function moreButton('));
  assert.match(render, /const first = tree\.querySelector\('\.tree-row\.active'\) \|\| tree\.querySelector\('\.tree-row'\);\s*if \(first\) first\.tabIndex = 0;/);
  assert.doesNotMatch(render, /tabindex: '0'/);
  // Tab bar and context menu keyboard handlers.
  const ui = app.slice(app.indexOf("$('tabs').addEventListener('keydown'"), app.indexOf("document.addEventListener('pointerdown'"));
  assert.match(ui, /ev\.key === 'ArrowRight'\) to = Math\.min\(i \+ 1, opens\.length - 1\)/);
  assert.match(ui, /ev\.key === 'Home'\) to = 0/);
  assert.match(ui, /\$\('menu'\)\.addEventListener\('keydown'/);
  assert.match(ui, /ev\.key === 'ArrowDown'\) to = i < 0 \? 0 : \(i \+ 1\) % items\.length/);
});

test('P29: the footer live region is scoped to sync status, and lock screens focus their heading', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /<footer class="status-bar">/);          // not the whole footer
  assert.match(html, /<span id="st-sync" aria-live="polite"><\/span>/);
  assert.ok(!/status-bar" aria-live/.test(html));
  // lockScreen focuses the first input, else the heading (recovery-code / waiting screens have none).
  const ls = app.slice(app.indexOf('function lockScreen('), app.indexOf('function busy('));
  assert.match(ls, /const head = card\.querySelector\('h1'\);\s*if \(head\) \{ head\.setAttribute\('tabindex', '-1'\); head\.focus\(\); \}/);
  // The raw Delete labels and the delete toasts now go through the translator.
  assert.doesNotMatch(app, /\['trash', 'Delete'/);
  assert.match(app, /\.deleteNote\(id\)\.then\(\(\) => true\), tr\('Note deleted'\)\)/);
  assert.match(app, /\.deleteFolder\(path\)\.then\(\(\) => true\), tr\('Folder deleted'\)\)/);
});

test('P29: the note graph has a keyboard list, stops the idle RAF loop and honours reduced motion', () => {
  const g = app.slice(app.indexOf('async function graphView('), app.indexOf('// --- Bookmarks'));
  // The canvas is decorative; a list of node buttons is the keyboard/SR equivalent.
  assert.match(g, /class: 'graph-canvas', 'aria-hidden': 'true'/);
  assert.match(g, /const renderList = \(\) =>[\s\S]*?class: 'graph-node'[\s\S]*?onclick: \(\) => openNode\(n\.id\)/);
  assert.match(g, /list\.addEventListener\('keydown'/);
  // The RAF loop reschedules only while there is energy or a drag, so a settled graph does not redraw at frame rate.
  assert.match(g, /if \(energy > 0\.02 \|\| dragNode >= 0\) raf = requestAnimationFrame\(tick\);\s*else running = false;/);
  assert.doesNotMatch(g, /draw\(\);\s*raf = requestAnimationFrame\(loop\);/);
  // Reduced motion: lay out to rest once and draw still, no animation loop.
  assert.match(g, /const reduce = matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches;/);
  assert.match(g, /if \(reduce\) \{ settleStatic\(\); draw\(\); return; \}/);
  assert.match(g, /const settleStatic = \(\) => \{\s*for \(let n = 0; n < 600 && energy > 0\.02; n\+\+\)/);
});

test('P29: folder delete counts notes, drawings, images, PDFs and subfolders separately', () => {
  const del = app.slice(app.indexOf('async function deleteFolder('), app.indexOf('// --- Open and edit'));
  assert.match(del, /const drawings = filesUnder\.filter\(\(f\) => f\.type === SKETCH_TYPE\)\.length;/);
  assert.match(del, /const images = filesUnder\.filter\(\(f\) => typeof f\.type === 'string' && f\.type\.startsWith\('image\/'\)\)\.length;/);
  assert.match(del, /const pdfs = filesUnder\.filter\(\(f\) => f\.type === 'application\/pdf'\)\.length;/);
  assert.match(del, /const subfolders = \(S\.vault\.index\.folders \|\| \[\]\)\.filter\(\(x\) => x\.startsWith\(under\)\)\.length;/);
  assert.match(del, /trn\(drawings, '1 drawing', '\{n\} drawings'\)/);
  assert.match(del, /new Intl\.ListFormat\(LANG, \{ style: 'long', type: 'conjunction' \}\)\.format\(parts\)/);
  assert.match(del, /Delete “\{name\}” and everything in it \(\{items\}\)\?/);
  // "empty folder" now means no notes, files or subfolders.
  assert.match(del, /parts\.length[\s\S]*?Delete the empty folder/);
});

test('P29: a stalled connect offers Retry and keeps the credentials, and github.js bounds every request', () => {
  assert.match(app, /const isRetryable = \(e\) => e\?\.name === 'TimeoutError' \|\| e\?\.message === 'timeout' \|\| e instanceof TypeError;/);
  const after = app.slice(app.indexOf('async function afterAuth('), app.indexOf('function makeRepo('));
  assert.match(after, /if \(errEl && isRetryable\(e\)\) \{[\s\S]*?tr\('Retry'\)[\s\S]*?return;/);
  // The retryable branch returns before clearing S.cred, so Retry can reuse the token.
  assert.ok(after.indexOf("tr('Retry')") < after.indexOf('S.cred = null;'));
  const gh = readFileSync(new URL('../public/js/github.js', import.meta.url), 'utf8');
  assert.match(gh, /const timer = setTimeout\(\(\) => controller\.abort\(\), timeout\);/);
  // Codex finding 2: the timer covers the body too — the body is awaited inside the timer's try, and the timer is
  // cleared only in finally (after the body read), never right after fetch() resolves the headers.
  assert.match(gh, /if \(accept\.includes\('raw'\)\) return await res\.text\(\);/);
  assert.match(gh, /return await res\.json\(\);/);
  // An abort during the fetch OR the body decode maps to the retryable TimeoutError; a real HTTP status does not.
  assert.match(gh, /if \(controller\.signal\.aborted && !\(e instanceof GitHubError\)\) \{\s*throw Object\.assign\(new Error\('timeout'\), \{ name: 'TimeoutError' \}\);/);
  assert.match(gh, /\} finally \{\s*clearTimeout\(timer\);/);
  // Within request(), the only clearTimeout calls are the finally and the one before the 401 re-request (which has
  // its own timer) — never one right after fetch() that would leave the body read unbounded.
  const reqMethod = gh.slice(gh.indexOf('async request('), gh.indexOf('async check()'));
  assert.ok((reqMethod.match(/clearTimeout\(timer\)/g) || []).length === 2, 'request() clears the timer only in finally and before the 401 re-request');
  assert.match(app, /timeout: 'GitHub did not answer in time\./);
});

test('P29: read-only and conflict drawing states are durable, not 3.5 s toasts', () => {
  // Read-only: a persistent banner in the drawing pane.
  const open = app.slice(app.indexOf('async function openDrawing('), app.indexOf('function scheduleDrawingSave()'));
  assert.match(open, /if \(readOnly\) \{[\s\S]*?box\.append\(h\('div', \{ class: 'drawing-banner', role: 'status' \}/);
  // Kept conflict copies: a persistent, dismissible notice with a link that opens the copy.
  const save = app.slice(app.indexOf('function saveDrawing()'), app.indexOf('// Combines two versions of a drawing'));
  assert.match(save, /persistentNotice\('', trf\('With the changes made elsewhere[\s\S]*?keptCopyLink\(res\.conflict\.path\)\)/);
  assert.match(save, /persistentNotice\('', trf\('This drawing was also changed elsewhere[\s\S]*?keptCopyLink\(res\.conflict\.path\)\)/);
  const helpers = app.slice(app.indexOf('function persistentNotice('), app.indexOf('// Sign-in screens'));
  assert.match(helpers, /function persistentNotice\(kind, \.\.\.parts\)[\s\S]*?class: 'notice-close'/);
  assert.match(helpers, /function openKeptCopy\(path\)[\s\S]*?S\.vault\?\.findFile\?\.\(path\)/);
});

test('P29: key rotation and member removal show progress inside the modal, not the obscured status bar', () => {
  const form = app.slice(app.indexOf('function keyChangeForm('), app.indexOf('async function changePassphraseModal('));
  assert.match(form, /const prog = h\('p', \{ class: 'rotate-progress', role: 'status', 'aria-live': 'polite', hidden: true \}\);/);
  assert.match(form, /const setProgress = \(msg\) => \{ prog\.textContent = msg \|\| ''; prog\.hidden = !msg; \};/);
  assert.match(form, /const result = await onSubmit\(fields\.map\(\(f\) => f\[1\]\.value\), setProgress\);/);
  // The rotation/removal/renew submit handlers write progress through the modal's setter, not $('st-sync').
  for (const fn of ['async function rotateKeyModal(', 'async function rotateSharedModal(', 'async function removeMemberModal(', 'async function renewRecoveryModal(']) {
    const body = app.slice(app.indexOf(fn), app.indexOf('{', app.indexOf(fn)) + 2000);
    assert.match(body, /progress\(trf\('Re-encrypting \{d\}\/\{t\}…'/, fn);
    assert.doesNotMatch(body, /st\.textContent = trf\('Re-encrypting/, fn);
  }
});

test('P29: the recovery-code screens offer Copy and Download, keeping the "I saved it" gate', () => {
  const ra = app.slice(app.indexOf('function recoveryActions('), app.indexOf('function showRecoveryCode('));
  assert.match(ra, /navigator\.clipboard\.writeText\(code\)/);
  assert.match(ra, /download\(new TextEncoder\(\)\.encode\(`\$\{code\}\\n`\), 'snowlog-recovery-code\.txt', 'text\/plain'\)/);
  // Both the first-run lock screen and the renew/rotate modal use it, before the "I have kept it" checkbox.
  const first = app.slice(app.indexOf('function showRecoveryCode('), app.indexOf('function showUnlock('));
  assert.match(first, /recoveryActions\(code\),\s*h\('label', \{ class: 'check', for: 'saved' \}/);
  const again = app.slice(app.indexOf('function showNewRecoveryCode('), app.indexOf('// After this device changed'));
  assert.match(again, /recoveryActions\(code\),\s*h\('label', \{ class: 'check', for: 'saved2' \}/);
});

test('P29: Quick capture is reachable from the More-options menu (its only mobile entry point)', () => {
  const nm = app.slice(app.indexOf('function noteMenu('), app.indexOf('// --- Actions and shortcuts'));
  assert.match(nm, /\['inbox', tr\('Quick capture'\), \(\) => captureModal\(\)\]/);
});

test('P29: modals scroll with sticky actions, safe-area insets are shared, tablet panes narrow, drawing hides the status bar', () => {
  const css = readFileSync(new URL('../public/css/app.css', import.meta.url), 'utf8');
  assert.match(css, /\.modal \{[\s\S]*?max-height: calc\(100dvh - 24px\);[\s\S]*?overflow-y: auto;/);
  assert.match(css, /\.modal-actions \{ position: sticky; bottom: -18px;/);
  assert.match(css, /--safe-top: env\(safe-area-inset-top, 0px\);/);
  assert.match(css, /\.modal-root \{[\s\S]*?max\(12vh, var\(--safe-top\)\)/);
  assert.match(css, /\.notices \{ position: fixed; top: calc\(12px \+ var\(--safe-top\)\)/);
  assert.match(css, /@media \(min-width: 761px\) and \(max-width: 1024px\) \{\s*:root \{ --left-w: 210px; --right-w: 200px; \}/);
  assert.match(css, /\.workspace:has\(\.drawing:not\(\[hidden\]\)\) \.status-bar \{ display: none; \}/);
});

test('P29: a drawing save serializes once per generation and fails fast without serializing', () => {
  const save = app.slice(app.indexOf('function saveDrawing()'), app.indexOf('// Combines two versions of a drawing'));
  // No serialization before the save chain: the sync check uses drawingLimit (no JSON), serialization is the single
  // drawingBytes(scene) inside the chain.
  const head = save.slice(0, save.indexOf('D.saving = D.saving'));
  assert.match(head, /const over = drawingLimit\(scene\);/);
  assert.doesNotMatch(head, /drawingBytes\(/);
  const bodyCount = (save.match(/bytes = drawingBytes\(scene\);/g) || []).length;
  assert.equal(bodyCount, 1, 'exactly one serialization of the queued scene');
  // drawing.js exposes the no-serialize limit check.
  const dj = readFileSync(new URL('../public/js/drawing.js', import.meta.url), 'utf8');
  assert.match(dj, /export const drawingLimit = \(scene\) => overLimits\(scene\);/);
});
