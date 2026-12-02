// © 2026 Sergio Santiago Bendaña Quesada. All rights reserved: no use, copy or reuse without written permission,
// and no use by AI or automated tools (training, datasets, retrieval, code generation, scraping). See LICENSE. snowlog-b50d2624
// Snowlog configuration. Nothing here is secret. Access to GitHub is a personal token typed by each person
// (ADR 0011): there is no sign-in service.
export const CONFIG = {
  // 'online': encrypted notes on GitHub. 'portable': the single-file build (set by the bundler).
  mode: 'online',

  // Private repository that holds the encrypted notes: the one proposed at sign-in. Each person can pick another
  // (auth.js → chosenRepo), remembered on the device.
  notesRepo: { owner: 'serbenda', repo: 'snowlog-notes', branch: 'main' },

  // Where GitHub lives. github.com by default; a company points these at GitHub Enterprise Cloud
  // (https://NAME.ghe.com, https://api.NAME.ghe.com, https://api.NAME.ghe.com/graphql) or GitHub Enterprise Server
  // (https://HOST, https://HOST/api/v3, https://HOST/api/graphql). `node scripts/configure-site.mjs` sets them
  // and the CSP together (docs/SELF_HOSTING.md).
  github: {
    web: 'https://github.com',
    api: 'https://api.github.com',
    graphql: 'https://api.github.com/graphql',
  },

  // Day-to-day organization: a dashboard note and a daily note.
  // These are the defaults: each vault can change them in "Settings" inside the app.
  // Vaults that already use the earlier Spanish names keep them (templates.js → LEGACY_WORKSPACE).
  workspace: {
    home: 'Home', // dashboard note
    dailyFolder: 'Daily', // folder of the daily notes (YYYY-MM-DD)
    templatesFolder: 'Templates', // templates folder (left out of queries)
    attachmentsFolder: 'Attachments', // where pasted images and PDFs go
    drawingsFolder: 'Drawings', // where drawings (sketch) are created
    dailyTemplate: 'Templates/Daily note',
    openDailyOnStart: true, // open today's note on start, if the daily folder exists
    inboxFolder: 'Inbox', // where quick captures land, to be sorted later
    archiveFolder: 'Archive', // where archived notes go, keeping their folders
    assistantNote: 'Assistant', // the owner's instructions for AI assistants (agent/ops.js → assistantGuide)
  },

  // Minutes of inactivity before locking and wiping the key from memory.
  lockAfterMinutes: 10,

  // PBKDF2-SHA256 iterations when creating a new vault.
  kdfIterations: 600000,

  // Saving: after saveDelayMs without typing, and at most every saveMaxWaitMs while typing non-stop.
  // Online, every save is a commit; locally, a write to disk (localSaveDelayMs).
  saveDelayMs: 4000,
  saveMaxWaitMs: 30000,
  localSaveDelayMs: 1000,
  // Days without a backup before a reminder (0 = never).
  backupReminderDays: 7,

  // Company rules for this copy (policy.js, docs/SELF_HOSTING.md → "Company rules"). Left out or empty, everything is
  // allowed. They shape what this copy offers; GitHub's own settings and the managed computers stay the real limits.
  policy: {
    // Owners (people or organizations) whose repositories can hold notes, e.g. ['acme']. [] = any.
    allowedOwners: [],
    // The longest lock (minutes unused) a person can choose. 0 = up to 240.
    maxLockMinutes: 0,
    // Notes in a folder on the computer or in the browser, without GitHub.
    localFolders: true,
    // The portable files: download links on the sign-in screen, and building them from this copy.
    portable: true,
    // 'all', 'encrypted' (encrypted backups only, no unencrypted export) or 'none'.
    backups: 'all',
    // Snowlog's agent server for AI assistants (agent/mcp.js).
    agentAccess: true,
  },
};
