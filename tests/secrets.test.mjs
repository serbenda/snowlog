// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hideSecrets, restoreSecrets } from '../public/js/secrets.js';

// Made-up values with the shapes of real ones.
const GH = `ghp_${'a1B2c3D4e5'.repeat(4)}`;
// Built from pieces, so the repository's secret scanner doesn't take these made-up values for real ones.
const AWS = ['AKIA', 'ABCDEFGHIJKLMNOP'].join('');
const JWT = ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiIxMjM0NTY3ODkwIn0', 'dozjgNryP4J3jVmNHl0w5N'].join('.');
const KEY = (end) => `-----${end} OPENSSH ${'PRIVATE'} KEY-----`;
const SECRETS = [
  [`My token is ${GH} for CI`, GH],
  [`github_pat_${'X'.repeat(30)}`, `github_pat_${'X'.repeat(30)}`],
  [`oauth gho_${'b'.repeat(36)}`, `gho_${'b'.repeat(36)}`],
  ['passphrase: correct horse battery', 'correct horse battery'],
  ['Passwort = Hund-Katze-9', 'Hund-Katze-9'],
  [`aws ${AWS} here`, AWS],
  [`slack xoxb-1234567890-abcdefghij`, 'xoxb-1234567890-abcdefghij'],
  [`key sk-ant-${'k'.repeat(30)}`, `sk-ant-${'k'.repeat(30)}`],
  [`openai sk-proj-${'Q'.repeat(24)}`, `sk-proj-${'Q'.repeat(24)}`],
  [`AIza${'z'.repeat(35)}`, `AIza${'z'.repeat(35)}`],
  [`stripe sk_live_${'9'.repeat(24)}`, `sk_live_${'9'.repeat(24)}`],
  [`jwt ${JWT}`, JWT],
  ['db: postgres://admin:s3cr3t-Pa55@db.local:5432/app', 's3cr3t-Pa55'],
  ['Password: hunter2', 'hunter2'],
  ['- **Contraseña**: perro azul 7', 'perro azul 7'],
  ['api_key: abc123xyz', 'abc123xyz'],
  ['GitHub token = tok_live_1', 'tok_live_1'],
  ['1. Wifi password: CasaRural2026', 'CasaRural2026'],
  ['Mot de passe : chat-noir', 'chat-noir'],
  ['PIN: 4821', '4821'],
  ['client_secret: "zzz-yyy"', '"zzz-yyy"'],
  ['Bank code %%secret 9911-22%% for the transfer', '9911-22'],
];
const LOOKALIKES = [
  'commit 0123456789abcdef0123456789abcdef01234567',
  'id 3f2504e0-4f89-11d3-9a0c-0305e82c3301',
  'The password policy says twelve characters at least.',
  'We use sk-learn for that, and tokens: 5',
  '## Password: how to choose one',
  '| password | the column |\n|---|---|',
  'https://example.com/path?user=me',
  'Secrets management is a topic for Monday.',
  'eyJ is how a JWT starts',
];

test('every kind of secret is hidden, and only the secret', () => {
  for (const [line, secret] of SECRETS) {
    const { text, secrets } = hideSecrets(line);
    assert.deepEqual(secrets, [secret], line);
    assert.equal(text, line.replace(secret, '[secret hidden #1]'), line);
  }
});

test('what only looks like a secret is left alone', () => {
  for (const line of LOOKALIKES) {
    const { text, secrets } = hideSecrets(line);
    assert.deepEqual({ text, secrets }, { text: line, secrets: [] }, line);
  }
});

test('private key and ```secret blocks: every line inside, with the same number of lines', () => {
  const doc = [
    'Server',
    KEY('BEGIN'),
    'b3BlbnNzaC1rZXktdjEAAAAA',
    'QyNTUxOQAAACA9',
    KEY('END'),
    '```secret',
    'recovery: one two three',
    '',
    'second line',
    '```',
    'after',
  ].join('\n');
  const { text, secrets } = hideSecrets(doc);
  assert.deepEqual(secrets, ['b3BlbnNzaC1rZXktdjEAAAAA', 'QyNTUxOQAAACA9', 'recovery: one two three', 'second line']);
  assert.equal(text.split('\n').length, doc.split('\n').length);
  assert.ok(text.includes(`${KEY('BEGIN')}\n[secret hidden #1]\n[secret hidden #2]\n-----END`));
  assert.match(text, /```secret\n\[secret hidden #3\]\n\n\[secret hidden #4\]\n```\nafter$/);
});

test('numbers follow the order in the note; two in a line', () => {
  const { text, secrets } = hideSecrets(`a ${GH}\nPassword: x1\nb ${AWS} and ${GH}`);
  assert.equal(text, 'a [secret hidden #1]\nPassword: [secret hidden #2]\nb [secret hidden #3] and [secret hidden #4]');
  assert.deepEqual(secrets, [GH, 'x1', AWS, GH]);
});

test('writing back the hidden text puts every secret back as it was', () => {
  const doc = `# Wifi\nPassword: CasaRural2026\nToken ${GH}\n`;
  const hidden = hideSecrets(doc).text;
  assert.equal(restoreSecrets(hidden, doc), doc);
  const edited = hidden.replace('# Wifi', '# Wifi at home').concat('New line\n');
  assert.equal(restoreSecrets(edited, doc), doc.replace('# Wifi', '# Wifi at home').concat('New line\n'));
  assert.equal(restoreSecrets('no secrets here', doc), 'no secrets here');
});

test('a made-up number is refused', () => {
  assert.throws(() => restoreSecrets('x [secret hidden #3]', 'Password: a'), /bad_secret_ref/);
  assert.throws(() => restoreSecrets('x [secret hidden #1]', ''), /bad_secret_ref/, 'a new note has none');
});

test('a secret put where it would show is refused (an assistant cannot read one back)', () => {
  const doc = 'Password: hunter2\n';
  assert.throws(() => restoreSecrets('The value is [secret hidden #1]\n', doc), /secret_moved/);
  assert.throws(() => restoreSecrets('# [secret hidden #1]\n', doc), /secret_moved/);
  // A copy where it shows is refused even while the original stays hidden in its place.
  assert.throws(() => restoreSecrets('Password: [secret hidden #1]\nIt is [secret hidden #1]\n', doc), /secret_moved/);
  // Somewhere it is still a secret: fine.
  assert.equal(restoreSecrets('Old password: [secret hidden #1]\n', doc), 'Old password: hunter2\n');
  // A token shape stays hidden wherever it goes.
  assert.equal(restoreSecrets('moved: [secret hidden #1]', `t ${GH}`), `moved: ${GH}`);
});

test('more places: PGP keys, YAML block values, JSON, table rows, a link before the label, our own text', () => {
  const pgp = '-----BEGIN PGP PRIVATE KEY BLOCK-----\nlQOYBF\n-----END PGP PRIVATE KEY BLOCK-----';
  assert.deepEqual(hideSecrets(pgp).secrets, ['lQOYBF']);
  assert.deepEqual(hideSecrets('db:\n  password: |\n    line one\n    line two\n  host: x').secrets, ['line one', 'line two']);
  assert.deepEqual(hideSecrets('{ "password": "x1y2" }').secrets, ['"x1y2" }']);
  assert.deepEqual(hideSecrets('| Service | Password |\n| Bank | 1234 |').secrets, [], 'a header row');
  assert.deepEqual(hideSecrets('| Bank | Password | 9876 |').secrets, ['9876']);
  assert.deepEqual(hideSecrets('- [[Bank|my bank]] password: hunter2').secrets, ['hunter2']);
  const own = hideSecrets('a note that says [secret hidden #7] literally');
  assert.deepEqual(own.secrets, ['[secret hidden #7]']);
  assert.equal(restoreSecrets(own.text, 'a note that says [secret hidden #7] literally'), 'a note that says [secret hidden #7] literally');
});

test('where a secret may go never depends on its value (a refusal tells nothing)', () => {
  const places = [
    'PIN: 12345678[secret hidden #1]', 'PIN: 123456789[secret hidden #1]', 'x sk-[secret hidden #1]',
    'https://u:[secret hidden #1]@h', '%%secret [secret hidden #1]%%', 'It is [secret hidden #1]',
    '# [secret hidden #1]', 'Password: [secret hidden #1] and more', '[secret hidden #1]x',
    '| Bank | Password | [secret hidden #1] |', '```secret\n[secret hidden #1]\n```',
  ];
  const outcome = (place, before) => { try { restoreSecrets(place, before); return 'ok'; } catch (e) { return e.message; } };
  for (const values of [['PIN: 4821', 'PIN: 1', 'Password: a%b/c@d e', 'Password: 123456789012345', 'Password: a%%b|c']]) {
    for (const place of places) {
      const seen = new Set(values.map((v) => outcome(place, v)));
      assert.equal(seen.size, 1, `${place}: ${[...seen]}`);
    }
  }
  // Tokens: the same for any token, wherever it stands alone.
  const tokens = [`t ${GH}`, `t ${AWS}`, `t sk-ant-${'k'.repeat(30)}`];
  for (const place of ['moved: [secret hidden #1]', 'x[secret hidden #1]', '[secret hidden #1]-y', '([secret hidden #1])']) {
    assert.equal(new Set(tokens.map((v) => outcome(place, v))).size, 1, place);
  }
});

test('a secret from a mark or a table cell goes back to its place', () => {
  for (const doc of ['code %%secret 9911-22%% here', '| Bank | PIN | 4821 |', 'x AIza' + 'z'.repeat(34) + '- y']) {
    assert.equal(restoreSecrets(hideSecrets(doc).text, doc), doc, doc);
  }
});

test('many secrets put back stay fast', () => {
  const doc = `\`\`\`secret\n${'line\n'.repeat(20000)}\`\`\``;
  const t = Date.now();
  assert.equal(restoreSecrets(hideSecrets(doc).text, doc), doc);
  assert.ok(Date.now() - t < 2000, `${Date.now() - t} ms`);
});

test('long lines stay fast (no pattern can be made slow)', () => {
  const lines = [
    'a.'.repeat(150000), `password: x${' '.repeat(150000)}y`, 'eyJ'.repeat(100000), 'x://u:'.repeat(50000),
    `%%secret ${'a'.repeat(200000)}`, `| ${'password | '.repeat(30000)}`, `${'sk-'.repeat(100000)}`,
  ];
  for (const line of lines) {
    const t = Date.now();
    hideSecrets(line);
    assert.ok(Date.now() - t < 1000, `${line.slice(0, 20)}… took ${Date.now() - t} ms`);
  }
});
