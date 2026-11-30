# README screenshots

The pictures in `docs/images/` are real screenshots of the portable build filled with made-up demo data, framed with
headless Microsoft Edge. To redo them after a UI change (PowerShell, from an empty work folder `W`):

1. Map the work folder as drive `V:` so no personal path shows up in the app: `subst V: W`.
2. Demo backups: `node make-demo.mjs V:\` and `node more-demo.mjs` (fictional files with deterministic contents, so
   unchanged files are identical between versions).
3. Unzip the portable build to `V:\` and start it with DevTools:
   `$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9333'; Start-Process V:\Versiary\Versiary.exe`
4. Fill the vault: `node populate.mjs`, then `node populate2.mjs` (the Skyforge saves are imported later through the
   real drag-and-drop dialog).
5. Screenshots (1280×800 at 2×, into `W\shots`): `node shots.mjs import`, then `node shots.mjs` for the rest.
6. Frames, banner and social preview: copy `src-tauri/app-icon.svg` to `W\art\icon.svg`, then
   `node render.mjs W W\art\out <repo>\node_modules\@fontsource-variable\inter\files` and copy the PNGs you need to
   `docs/images/`.
7. Clean up: close the app, `subst V: /d`, delete `W`.

`social-preview.png` is meant for GitHub → Settings → Social preview (it can only be uploaded in the browser).
