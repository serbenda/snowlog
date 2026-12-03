# P16 — The documents a security team asks for

- **Stage:** S5
- **Status:** ✅ done (the SBOM goes into releases once the owner applies the Desktop workflow change below)
- **Issue:** —
- **Dates:** 2026-12-02 → 2026-12-02
- **Owner approvals:** 2026-12-02 "empieza con S4, S5"

## Goal
What a company's security team reads before saying yes: how Snowlog protects notes and where data goes, what each
release is made of and proof of where it was built, and how accessible it is.

## Scope
**In:**
- [SECURITY_WHITEPAPER.md](../SECURITY_WHITEPAPER.md): what runs where, how data flows (with a diagram),
  cryptography, access, protections in the page, what it does not protect against, supply chain, reporting.
- `scripts/make-sbom.mjs`: the SBOM in CycloneDX 1.6 JSON (the web app and the drawing engine; every Rust crate of the
  desktop app with its checksum; the Tauri CLI marked as a build tool, not shipped). The same commit gives the same
  file. `snowlog-release.sh` attaches it with its provenance when the Desktop workflow makes it.
- [ACCESSIBILITY.md](../ACCESSIBILITY.md): a WCAG 2.2 A/AA conformance report (VPAT 2.5 style), self-assessed.
- What the accessibility check found, fixed: the editor kept the keyboard focus (Tab indents) — now Esc, then Tab,
  moves on, and the help lists it; Esc closes a link preview; `prefers-reduced-motion` turns off transitions.

**Out:**
- A third-party audit or screen-reader testing by their users: the report says so.
- Changing `.github/workflows/desktop.yml` (owner only, guardrails): the change is handed to the owner:
  ```yaml
      # The SBOM (CycloneDX) of this commit goes with the release, with the same signed provenance.
      - name: SBOM (Linux)
        if: runner.os == 'Linux'
        run: node scripts/make-sbom.mjs out/snowlog-sbom.cdx.json
  ```
  after the "Portable files (Linux)" step, and `scripts/make-sbom.mjs` added to the workflow's `paths`.

## Acceptance criteria
- [x] SBOM: valid CycloneDX shape, every crate of `Cargo.lock` with a SHA-256, unique references, every dependency
  reference exists, the same output twice (`sbom.test.mjs`).
- [x] In the browser: accessible names, labels, ids, language and contrast (light and dark) checked on the main
  screen; keyboard leaves the editor with Esc then Tab.
- [x] Every claim in the white paper and the report checked against the code.

## Security impact
- None to the app; the documents describe it. The SBOM lists only what is public in the lockfiles.

---

## Result
- **What was done:** as in *In*.
- **How it was tested:** `npm test`, e2e, and in the browser.
- **What was left out and why:** as in *Out*.
- **Lessons learned:** writing the accessibility report found a real problem (Tab kept the focus in the editor);
  claims are checked before they are written.
- **PR:** see the development → main PR.
