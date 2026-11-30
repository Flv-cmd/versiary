# Versiary — a vault for versions and backups

Versiary is a Windows app that keeps your backups, game saves and file versions organized by project — with a version
timeline, notes, tags, comparison and an encrypted section for private things.

The interface is in English by default; Russian can be selected in **Settings → Language**.

Versiary is free and open source under the [MIT License](LICENSE).

## Download

Get the latest version on the [Releases](../../releases) page. Two editions are available:

| Edition | File | Where settings live | Good for |
|---|---|---|---|
| **Installer** | `Versiary_<version>_x64-setup.exe` | your Windows profile (`%APPDATA%\com.versiary.desktop`) | everyday use on one PC; Start menu shortcut, uninstaller |
| **Portable** | `Versiary_<version>_x64-portable.zip` | the `data` folder next to `Versiary.exe` | USB drives, carrying the app and the vault between computers |

The installer installs for the current user only (no administrator rights needed). The portable edition is the same
program plus a `versiary-portable.txt` marker file; delete the marker to switch it to installed-style settings.
In portable mode the vault path is stored relative to the program folder, so it keeps working when the drive letter
changes.

**Requirements:** Windows 10 or 11 (64-bit) with the Microsoft Edge WebView2 Runtime, which is built into both.

**Windows SmartScreen.** The builds are not code-signed, so on first start Windows may show "Windows protected your
PC". Click **More info → Run anyway**. Each release lists the SHA-256 of its files, so you can check that your download
is the original: `Get-FileHash .\Versiary_<version>_x64-setup.exe`.

**Privacy.** Versiary works offline. It doesn't send any information to other computers or servers.

## How it works

- **The vault** is a single folder (an HDD is a good place): `vault.db` (SQLite with the descriptions), `objects/`
  (files) and `sealed/` (encrypted files). Copying this folder to another drive is a complete backup.
- Files are copied **as they are**: a zip stays a zip, a folder stays a folder. Originals are never touched on import.
- **Content deduplication**: a file with the same SHA-256 is stored once; the hash is verified again on export.
- **Archive contents** (zip, 7z, rar) are read without extracting, so you can browse and compare versions. Zip names in
  the old Windows cp866 encoding are decoded correctly.
- **Secure section**: files, names, notes, labels, tags, formats and project descriptions are encrypted with
  XChaCha20-Poly1305; the key is derived from the master password with Argon2id. The version date and size stay
  visible. The section locks after 15 minutes of inactivity and on exit; decrypted temporary copies are deleted then.
- **Smart import**: file names are parsed automatically — project, date, version, note in brackets, tags
  (e.g. `mylinks backup 20.01.2026 (before claude, working).zip` → project *mylinks*, 2026-01-20, tag *before Claude*,
  marked as working).

## Your data is safe across updates

| What | Where | Touched by an update? |
|---|---|---|
| The program | install folder (`%LOCALAPPDATA%\Versiary`) or the portable folder | replaced |
| The vault (all files) | the folder chosen on first start | **no** |
| Settings (vault path, language) | `%APPDATA%\com.versiary.desktop\config.json` or `data\config.json` | **no** |
| Interface data (theme) | `%LOCALAPPDATA%\com.versiary.desktop` or `data\webview` | **no** |

## Building from source

You need Node.js, Rust (rustup) and Visual Studio Build Tools (C++).

```powershell
npm install
npm run tauri dev       # development mode
npm run build:all       # installer + portable zip
```

Results:

- `src-tauri\target\release\bundle\nsis\Versiary_<version>_x64-setup.exe`
- `src-tauri\target\release\bundle\portable\Versiary_<version>_x64-portable.zip`

The release build replaces local folder paths (your user profile, the project folder) inside the program with short
placeholders, so the built files don't carry the name of your Windows account.

## Tests

```powershell
npm test                          # file-name parsing and translations
cd src-tauri; cargo test --lib    # encryption, paths, archives, migrations
```

## Compatibility rules (for every new version)

Goal: an update never loses files, settings or access to the secure section.

1. **Never change the identifier `com.versiary.desktop`.** The settings location depends on it.
2. **The database schema changes only through migrations** in `src-tauri/src/db.rs`: bump `SCHEMA_VERSION` and add a
   step to `migrate()`. Migrations only add columns and tables and move data; they never delete anything.
3. **Every previous schema version has a migration test** with real data (see `db::tests::migrates_v1_vault`).
4. **An older app refuses to open a newer vault** instead of damaging it.
5. **File formats are versioned.** Encrypted files start with the `VLTS1` marker; a new format gets a new marker and
   the old one stays readable. Plain objects are files named by their hash; that format doesn't change.
6. **Old records are upgraded gently**, like secure records of older versions on unlock (`reseal_legacy` in
   `commands.rs`) — no data loss and no required user action.
7. **Every interface string is translated.** English is the base language; `src/i18n-ru.ts` holds the Russian texts,
   and `tests/i18n.test.ts` fails if a translation is missing or Russian text is hard-coded.

## License

Versiary is released under the [MIT License](LICENSE). It uses open-source libraries and the Inter font; RAR listing
uses the UnRAR library by Alexander Roshal under its own license. The full list with license texts is in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) (regenerate it with `node scripts/third-party-notices.mjs` after
changing dependencies).
