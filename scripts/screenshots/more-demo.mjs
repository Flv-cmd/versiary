import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
// Same path and size -> same bytes, so unchanged files are identical across versions.
function randomBytes(n, seed = "") { const out = Buffer.alloc(n); let i = 0, k = 0; while (i < n) { const h = createHash("sha256").update(seed + ":" + n + ":" + k++).digest(); h.copy(out, i, 0, Math.min(32, n - i)); i += 32; } return out; }
import { execFileSync } from "node:child_process";
const out = "V:\\Backups2";
const src = "V:\\_src2";
rmSync(out, { recursive: true, force: true });
rmSync(src, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const put = (base, files) => {
  for (const [r, c] of Object.entries(files)) {
    const p = join(base, r);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, typeof c === "number" ? randomBytes(c, r) : c);
  }
};
const pack = (name, files) => {
  const d = join(src, name);
  put(d, files);
  execFileSync("C:\\Windows\\System32\\tar.exe", ["-a", "-cf", join(out, name), "-C", d, ...readdirSync(d)]);
};
pack("travel-blog 10.02.2026.zip", { "index.html": "<h1>Trips</h1>", "posts/iceland.md": "# Iceland\n", "images/iceland.jpg": 830000, "wp-config.php": "<?php // demo\n" });
pack("travel-blog 21.07.2026 (new theme).zip", { "index.html": "<h1>Trips</h1>", "posts/iceland.md": "# Iceland\n", "posts/japan.md": "# Japan\n", "images/iceland.jpg": 830000, "images/japan.jpg": 910000, "theme/style.css": "body{}" });
pack("landing-page 14.05.2026.zip", { "index.html": "<h1>Launch</h1>", "styles.css": "h1{}", "hero.webp": 240000 });
pack("Read-Later-v0.9.zip", { "manifest.json": "{}", "background.js": "//", "popup.html": "<p>", "icon.png": 6000 });
pack("Read-Later-v1.0.zip", { "manifest.json": "{}", "background.js": "// 1.0", "popup.html": "<p>", "options.html": "<p>", "icon.png": 6000 });
put(join(out, "Logo design 03.03.2026"), { "logo.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>", "logo.png": 64000, "sketches/a.png": 410000 });
put(join(out, "Logo design 19.06.2026 (final)"), { "logo.svg": "<svg xmlns='http://www.w3.org/2000/svg'><circle r='4'/></svg>", "logo.png": 66000, "logo-dark.png": 65000, "sketches/a.png": 410000 });
pack("chat history export 12.08.2026.zip", { "conversations.json": 1_200_000, "chat.html": "<html>" });
pack("Phone camera roll 2026.zip", Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`DCIM/PXL_2026${String(i + 1).padStart(2, "0")}.jpg`, 1_900_000 + i * 50_000])));
put(join(out, "Tax documents 2025"), { "Income statement.pdf": 210000, "Receipts/2025-03.pdf": 90000, "Receipts/2025-09.pdf": 87000, "Return.pdf": 330000 });
put(join(out, "Laptop dotfiles 01.09.2026"), { ".gitconfig": "[user]\n\tname = demo\n", ".bashrc": "alias ll='ls -la'\n", "vscode/settings.json": "{}" });
rmSync(src, { recursive: true, force: true });
console.log("ok");
