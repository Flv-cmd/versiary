<p align="center">
  <img src="docs/images/banner.png" alt="Versiary — a vault for your backups and file versions" width="100%">
</p>

<p align="center">
  <a href="https://github.com/Flv-cmd/versiary/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Flv-cmd/versiary?style=flat-square&color=2557d6&label=release"></a>
  <a href="https://github.com/Flv-cmd/versiary/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/Flv-cmd/versiary/total?style=flat-square&color=2557d6"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-2557d6?style=flat-square"></a>
  <img alt="Windows 10 and 11" src="https://img.shields.io/badge/Windows-10%20%7C%2011-2557d6?style=flat-square">
</p>

<p align="center">
  <a href="https://github.com/Flv-cmd/versiary/releases/latest"><b>⬇ Download for Windows</b></a>
  &nbsp;·&nbsp; <a href="#features">Features</a>
  &nbsp;·&nbsp; <a href="#building-from-source">Build from source</a>
</p>

Versiary keeps your backups and file versions organized by project — documents, photos, videos, website and code
projects, archives, anything you want to keep several versions of. With a version timeline, notes, tags, comparison
and an encrypted section for private things. Everything stays on your computer: no account, no cloud, no tracking.

The interface is in English by default; Russian can be selected in **Settings → Language**.

## Features

### Drop files in — that's it

Drag files or folders onto the window and check which project each one goes to. The date, version and note are read
from the file name (`Holiday photos 14.08.2026 (Italy).zip` → project *Holiday photos*, August 14, note *Italy*);
you can change them later in the version card. The originals are only read, never moved or changed.

![Adding files: one line per file](docs/images/import.png)

### Every version on a timeline

Each project keeps its versions in order, with labels, notes, tags and a "working" mark for the ones you can trust.
Identical files are stored once (SHA-256 deduplication) and checked again on export.

![Project timeline in the dark theme](docs/images/project-dark.png)

### See what changed

Compare any two versions file by file: what was added, removed or changed, with sizes.

![Comparing two versions of a website backup](docs/images/compare.png)

### Look inside archives without extracting

Browse zip, 7z and rar archives right in the vault. Old Windows zip names in the cp866 encoding are shown correctly.

![Contents of a zip archive](docs/images/contents.png)

### Find any file, even inside archives

Search covers project names, version labels, notes and tags, and the files inside stored archives and folders. The
Secure section is never searched.

![Search results showing files inside archives](docs/images/search.png)

### A locked section for private things

Recovery codes, password exports and other secrets go to the Secure section. Files, names, notes and tags there are
encrypted with XChaCha20-Poly1305; the key comes from your master password via Argon2id. The section locks itself
after 15 minutes of inactivity and on exit, and decrypted temporary copies are deleted.

![Secure section in the dark theme](docs/images/secure-dark.png)

## Download

Get the latest version on the [Releases](https://github.com/Flv-cmd/versiary/releases/latest) page. Two editions are
available:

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

**Privacy and updates.** Versiary works offline. The only thing it sends over the network is an update check: at
most once a day it asks GitHub for the number of the latest version — nothing about you or your files is sent. When a
new version is out, a line at the top of the window offers to download it; installing stays your choice. You can check
by hand or turn the automatic check off in **Settings → Updates**.

## How the vault works

- **The vault** is a single folder (an HDD is a good place): `vault.db` (SQLite with the descriptions), `objects/`
  (files) and `sealed/` (encrypted files). Copying this folder to another drive is a complete backup.
- Files are copied **as they are**: a zip stays a zip, a folder stays a folder.
- **Your data is safe across updates** — the program and your files are kept apart:

| What | Where | Touched by an update? |
|---|---|---|
| The program | install folder (`%LOCALAPPDATA%\Versiary`) or the portable folder | replaced |
| The vault (all files) | the folder chosen on first start | **no** |
| Settings (vault path, language) | `%APPDATA%\com.versiary.desktop\config.json` or `data\config.json` | **no** |
| Interface data (theme) | `%LOCALAPPDATA%\com.versiary.desktop` or `data\webview` | **no** |

## Building from source

You need Node.js, Rust (rustup) and Visual Studio Build Tools (C++). The app is built with
[Tauri 2](https://tauri.app), React and Rust.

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

### Tests

```powershell
npm test                          # file-name parsing and translations
cd src-tauri; cargo test --lib    # encryption, paths, archives, migrations
```

### Compatibility rules (for every new version)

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

The screenshots show made-up demo data.
