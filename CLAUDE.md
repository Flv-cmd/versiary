# Versiary — notes for Claude Code

Versiary is a Windows desktop app (Tauri 2 + React 19 + Rust) that keeps backups and file versions in a
"vault": projects with a version timeline, notes, tags, archive browsing (zip/7z/rar), version comparison, content
deduplication and an encrypted Secure section. User-facing overview, editions and compatibility rules: `README.md`.

## Layout

- `src-tauri/src/lib.rs` — app state, `tr!` macro (bilingual backend messages), portable-mode detection, window
  creation (WebView data dir is set in code for portable mode), Rust-side auto-lock thread, exit cleanup.
- `src-tauri/src/commands.rs` — every Tauri command (vault, projects, versions, import, export, search, secure section,
  integrity check), config file handling, unit tests.
- `src-tauri/src/store.rs` — content-addressed objects (`objects/ab/<sha256>`) and encrypted ones (`sealed/<id>.bin`).
- `src-tauri/src/crypto.rs` — Argon2id KEK → wrapped DEK; chunked XChaCha20-Poly1305 (marker `VLTS1`).
- `src-tauri/src/archive.rs` — zip/7z/rar listing without extraction (cp866 zip names, entry limit, panic guard).
- `src-tauri/src/db.rs` — SQLite schema, `SCHEMA_VERSION`, step-by-step `migrate()`, migration tests.
- `src/updates.ts` + `src/version.ts` — update check: the WebView fetches
  `api.github.com/repos/Flv-cmd/versiary/releases/latest` (allowed by `connect-src` in the CSP) at most once a day
  (prefs in localStorage `versiary-updates`); `UpdateBar` shows the notice, Settings → Updates has the button; the
  `open_release_page` command opens only `github.com/Flv-cmd/versiary/releases/…` in the browser. No auto-install.
- `src/` — React UI: `App.tsx`, `components/`, `i18n.ts` + `i18n-ru.ts` (translations), `parse.ts` (file-name parsing),
  `format.ts`, `api.ts` (invoke wrappers), `types.ts`.
- `tests/` — Node tests (`node --test`): file-name parsing and translation completeness.
- `scripts/build-installer.ps1` — release build (`npm run build:installer`); remaps local paths out of the exe.
- `scripts/package-portable.ps1` — builds the portable zip from the release exe.
- `scripts/third-party-notices.mjs` — regenerates `THIRD-PARTY-NOTICES.md` (run after any dependency change).
- `scripts/screenshots/` — demo data + CDP screenshots + headless-Edge framing for `docs/images/` (see its README).
- `src-tauri/app-icon.svg` — the icon source (`npx tauri icon` → `src-tauri/icons/`, keep only the existing files);
  `src/assets/logo.svg` is the same picture used in the sidebar.
- `LICENSE` — MIT, copyright "Flv-cmd". The repository `Flv-cmd/versiary` is public: code and releases together.

## Commands

```powershell
npm install
npm run tauri dev               # dev mode (Vite on :1420)
npm test                        # Node tests
cd src-tauri; cargo test --lib  # Rust tests
npm run build:all               # NSIS installer + portable zip
```

Outputs: `src-tauri/target/release/bundle/nsis/Versiary_<v>_x64-setup.exe` and
`src-tauri/target/release/bundle/portable/Versiary_<v>_x64-portable.zip`.

Windows shell notes: `cargo` may be missing from PATH in agent shells (prepend `%USERPROFILE%\.cargo\bin`). Git Bash's
`tar` is GNU tar; use `C:\Windows\System32\tar.exe` (bsdtar) for zip/7z. Version is set in three places:
`src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `package.json`.

**Privacy (public repository).** Commits are authored as `Flv-cmd` with the GitHub noreply address and dated in UTC:
commit with `TZ=UTC` (Git Bash) or `$env:TZ='UTC'` (PowerShell) so no local time zone gets into the history. Never
put real names, e-mails, local paths or account names into code, docs, commit messages or build metadata. Release
builds go through `scripts/build-installer.ps1` (a bare `npx tauri build` would embed `C:\Users\<account>\...` paths).

## Rules that must hold

**Network**
- The only network request is the update check (version number from GitHub). Never send user data, file names,
  paths or telemetry; don't widen `connect-src` beyond `https://api.github.com`.

**Data safety**
- Originals are only ever opened for reading; nothing outside the vault is deleted. The only deletions allowed are:
  objects inside the vault (ids validated by `store::blob_path`), the app's own temp files (`*.part`,
  `%TEMP%\versiary-open`), and a folder the app itself just created when an export fails.
- Export never overwrites an existing file (`write_blob` refuses; names get ` (1)`, ` (2)`).
- Everything read from `vault.db` is untrusted: validate blob ids, run paths through `safe_rel`, check that a version's
  blobs match its section (`check_blob_kind`).
- A version's file is written to the database only after its objects exist (import re-checks under the lock).

**Secure section**
- Names, notes, labels, tags, formats and project descriptions of secure items are stored only inside encrypted data.
- Deleting or moving secure items requires the section to be unlocked.
- Decrypted temporary copies live in `%TEMP%\versiary-open\secure` and are removed on lock and on exit.

**Compatibility** (details in `README.md`)
- Never change the identifier `com.versiary.desktop`.
- Schema changes go through `migrate()` with a new `SCHEMA_VERSION` and a migration test; migrations never delete data.
- Old formats stay readable; new encrypted formats get a new marker.

**Language**
- English is the base language of the UI, installer, README and GitHub pages; Russian is optional (Settings → Language).
- Every UI string goes through `t("English text")` and needs an entry in `src/i18n-ru.ts`; `tests/i18n.test.ts` fails
  on missing or stale keys and on hard-coded Russian. Backend messages use `tr!("English", "Русский")`.

## Testing a release end to end

Launch any build with `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<port>` and drive the webview over
the Chrome DevTools Protocol (`/json/list` → WebSocket → `Runtime.evaluate` / `Page.captureScreenshot`). Inside the page,
`window.__TAURI_INTERNALS__.invoke(...)` calls real commands, and drag-and-drop can be simulated by emitting
`tauri://drag-drop` through `plugin:event|emit`.

Checklist used for 0.1.0:
- Installer: `setup.exe /S` → files in `%LOCALAPPDATA%\Versiary`, HKCU uninstall key, shortcuts; English welcome; import;
  switch to Russian; restart keeps settings; upgrade over a running app (build a second installer with
  a temporary "version" in tauri.conf.json — `--config` did not change the version in the 2026-11-30 test, and Windows
  PowerShell 5.1 drops the `--` of `npm run … -- …`) keeps data, language, theme and the master password;
  `uninstall.exe /S` keeps vault and settings; reinstall reopens the vault.
- Worst case: install with `/S /D=<folder full of user files>`, uninstall with `/S /DELETEAPPDATA` — every user file must
  survive (the uninstaller deletes only `Versiary.exe`, `uninstall.exe` and its own shortcuts).
- Portable: unzip, "Keep the vault next to the program", import, Russian, dark theme; move the folder elsewhere and
  relaunch — vault, language and theme survive; nothing is written to `%APPDATA%`/`%LOCALAPPDATA%\com.versiary.desktop`.

## Release process

1. Bump the version (three files), run `npm test` and `cargo test --lib`, regenerate `THIRD-PARTY-NOTICES.md` if
   dependencies changed, then `npm run build:all`.
2. Run the end-to-end checklist above on the built files; check that the exe contains no `C:\Users\` paths.
3. Tag `vX.Y.Z` (annotated, `TZ=UTC`) and push it to `Flv-cmd/versiary`.
4. `gh release create vX.Y.Z --repo Flv-cmd/versiary` with both files and their SHA-256 in the notes.
   Keep it `--latest` and the tag in `vX.Y.Z` form: installed apps learn about the release from `releases/latest`.

Known: builds are not code-signed — the owner decided against signing (2026-11-29); SmartScreen warns on first run and
the README tells users how to get past it. The release exe in `target/release` is patched
with the NSIS bundle type — keep this in mind when adding an updater (the portable edition must not self-update via NSIS).
