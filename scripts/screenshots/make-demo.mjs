// Creates fictional demo backups for Versiary screenshots. Usage: node make-demo.mjs <drive-root>
import { mkdirSync, writeFileSync, rmSync, utimesSync } from "node:fs";
import { join, dirname } from "node:path";
import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
// Same path and size -> same bytes, so unchanged files are identical across versions.
function randomBytes(n, seed = "") { const out = Buffer.alloc(n); let i = 0, k = 0; while (i < n) { const h = createHash("sha256").update(seed + ":" + n + ":" + k++).digest(); h.copy(out, i, 0, Math.min(32, n - i)); i += 32; } return out; }
import { execFileSync } from "node:child_process";

const root = process.argv[2];
const src = join(root, "_src");
const out = join(root, "Backups");
rmSync(src, { recursive: true, force: true });
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const TAR = "C:\\Windows\\System32\\tar.exe";

function put(base, files) {
  for (const [rel, content] of Object.entries(files)) {
    const p = join(base, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, typeof content === "number" ? randomBytes(content, rel) : content);
  }
}
function pack(name, files, format = "zip") {
  const dir = join(src, name);
  put(dir, files);
  const target = join(out, name);
  const args = format === "7z" ? ["--format", "7zip", "-cf", target, "-C", dir, ...readdirSync(dir)] : ["-a", "-cf", target, "-C", dir, ...readdirSync(dir)];
  execFileSync(TAR, args);
}
function folder(name, files) {
  put(join(out, name), files);
}

const html = (title, body) => `<!doctype html>\n<html><head><title>${title}</title><link rel="stylesheet" href="css/style.css"></head>\n<body>${body}</body></html>\n`;
const site1 = {
  "index.html": html("Portfolio", "<h1>Hi, I'm Alex</h1>"),
  "about.html": html("About", "<p>Designer and photographer.</p>"),
  "css/style.css": "body{font-family:system-ui;margin:0}\nh1{font-size:3rem}\n",
  "js/app.js": "console.log('portfolio');\n",
  "images/hero.jpg": 284000,
  "images/avatar.png": 48000,
};
const site2 = {
  ...site1,
  "gallery.html": html("Gallery", "<div class=grid></div>"),
  "js/gallery.js": "export function grid(){ /* masonry */ }\n",
  "images/gallery/01.jpg": 412000,
  "images/gallery/02.jpg": 398000,
  "images/gallery/03.jpg": 441000,
  "css/style.css": site1["css/style.css"] + ".grid{display:grid;gap:12px}\n",
};
const site3 = {
  ...site2,
  "contact.html": html("Contact", "<form></form>"),
  "images/gallery/04.jpg": 377000,
  "js/app.js": "console.log('portfolio v3');\nimport './gallery.js';\n",
};
const { ["about.html"]: _a, ["js/app.js"]: _b, ...site3rest } = site3;
const site4 = {
  ...site3rest,
  "index.html": html("Alex — design & photo", "<main id=app></main>"),
  "css/style.css": ":root{--accent:#378add}\nbody{font-family:Inter,system-ui}\n",
  "css/redesign.css": ".hero{min-height:80vh}\n",
  "js/main.js": "import { grid } from './gallery.js';\ngrid();\n",
  "images/hero.webp": 196000,
  "favicon.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>",
};
pack("portfolio-site backup 12.01.2026.zip", site1);
pack("portfolio-site backup 03.03.2026 (new gallery).zip", site2);
pack("portfolio-site backup 18.05.2026 (before redesign, working).zip", site3);
pack("portfolio-site backup 02.09.2026 (redesign).zip", site4);

const save = (n) => ({ "slot1.sav": 1_420_000 + n, "slot2.sav": 1_388_000 + n, "settings.ini": "[video]\nresolution=2560x1440\nvsync=on\n", "screenshots/last.png": 920_000 });
pack("Skyforge saves 14.02.2026 (act 2).zip", save(0));
pack("Skyforge saves 02.04.2026 (boss fight).zip", { ...save(4096), "slot3.sav": 1_402_000 });
pack("Skyforge saves 30.04.2026 (100% complete).zip", { ...save(9000), "slot3.sav": 1_455_000, "achievements.dat": 24_000 });

const ext = (v, extra = {}) => ({
  "manifest.json": JSON.stringify({ manifest_version: 3, name: "Tab Cleaner", version: v, permissions: ["tabs", "storage"] }, null, 2),
  "background.js": `// Tab Cleaner ${v}\nchrome.tabs.onUpdated.addListener(() => {});\n`,
  "popup/popup.html": "<!doctype html><button id=clean>Clean up</button>",
  "popup/popup.css": "button{padding:8px 14px}",
  "icons/icon128.png": 9800,
  ...extra,
});
pack("Tab-Cleaner-v1.0.0.zip", ext("1.0.0"));
pack("Tab-Cleaner-v1.1.0.zip", ext("1.1.0", { "options/options.html": "<!doctype html><h1>Options</h1>" }));
pack("Tab-Cleaner-v1.2.0 (Claude).zip", ext("1.2.0", { "options/options.html": "<!doctype html><h1>Options</h1><label>Auto</label>", "src/rules.js": "export const rules = [];\n" }));

pack(
  "Family photos 2025.7z",
  Object.fromEntries(
    [
      ...Array.from({ length: 9 }, (_, i) => [`Summer/IMG_${2410 + i}.jpg`, 2_600_000 + i * 91_000]),
      ...Array.from({ length: 6 }, (_, i) => [`Winter/IMG_${3120 + i}.jpg`, 2_900_000 + i * 77_000]),
      ["Birthday/VID_0412.mp4", 9_400_000],
    ],
  ),
  "7z",
);

pack("google takeout 05.01.2026.zip", {
  "Takeout/Mail/All mail.mbox": 3_800_000,
  "Takeout/Drive/Notes.txt": "Ideas for 2026\n",
  "Takeout/Calendar/Personal.ics": "BEGIN:VCALENDAR\nEND:VCALENDAR\n",
  "Takeout/Contacts/All Contacts.vcf": "BEGIN:VCARD\nEND:VCARD\n",
  "Takeout/archive_browser.html": html("Takeout", ""),
});

folder("Thesis 01.06.2026", {
  "Chapter 1 - Introduction.docx": 48_000,
  "Chapter 2 - Related work.docx": 61_000,
  "Chapter 3 - Method.docx": 55_000,
  "references.bib": "@book{knuth1997, title={The Art of Computer Programming}}\n",
  "figures/pipeline.png": 140_000,
});
folder("Thesis 15.08.2026 (final)", {
  "Chapter 1 - Introduction.docx": 51_000,
  "Chapter 2 - Related work.docx": 66_000,
  "Chapter 3 - Method.docx": 72_000,
  "Chapter 4 - Results.docx": 58_000,
  "Thesis - final.pdf": 1_900_000,
  "references.bib": "@book{knuth1997, title={The Art of Computer Programming}}\n@article{lamport1978}\n",
  "figures/pipeline.png": 152_000,
  "figures/results.png": 133_000,
});

put(out, {
  "Recovery codes 2026.txt": "Example recovery codes (demo data)\n1111-2222\n3333-4444\n",
  "Password export (old laptop).csv": "name,url,username,password\nexample,https://example.com,demo,demo\n",
});

// Plausible file times.
const t = new Date("2026-09-10T12:00:00Z");
for (const f of ["Recovery codes 2026.txt", "Password export (old laptop).csv"]) utimesSync(join(out, f), t, t);
rmSync(src, { recursive: true, force: true });
console.log("demo backups ready in", out);
