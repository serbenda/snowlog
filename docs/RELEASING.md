# Releasing a version

1. **Before:** the owner's checks on real devices for this release ([P02](phases/P02-security-review.md)), `main`
   green, and if the vault code changed, a vault made by it in `tests/fixtures/vaults/`
   (`node scripts/make-vault-fixtures.mjs`, after adding its merge to `VERSIONS`).
2. **The version** (agent or owner), on `development`:
   ```bash
   node scripts/set-version.mjs 1.0.0
   ```
   It sets `package.json`, the desktop app (`tauri.conf.json`, `Cargo.toml`, `Cargo.lock`), the MCP server
   (`agent/mcp.js`) and turns CHANGELOG's
   `[Unreleased]` into `[1.0.0] - date`. `npm test`, commit, PR to `main`, merge.
3. **The release** (owner): `~/workspace/claude/snowlog-release.sh 1.0.0`. It checks that `main` is at that version,
   runs the Desktop workflow on `main`'s commit, downloads the executables and both portable files, verifies each
   one's signed provenance, tags `v1.0.0` and publishes the release with every file and its `.intoto.jsonl`.
4. **After:** the web version is already the new one (Pages publishes `main`).

What is attached: `snowlog-windows.exe`, `snowlog-macos.zip`, `snowlog-linux.AppImage`, `snowlog-portable.html`,
`snowlog-portable-github.html`, and the SBOM `snowlog-sbom.cdx.json` (`scripts/make-sbom.mjs`, once the Desktop
workflow makes it), each with its provenance. Anyone can check a file:
`gh attestation verify <file> -R serbenda/snowlog`.
