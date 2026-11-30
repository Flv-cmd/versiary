// Renders README artwork (framed screenshots, banner, social preview) with headless Edge.
// Usage: node render.mjs <work-dir> <out-dir> <inter-font-dir>   (work-dir holds shots/*.png and art/icon.svg)
import { writeFileSync, mkdirSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const [S, OUT, FONTS] = process.argv.slice(2);
const ART = join(S, "art");
const SHOTS = join(S, "shots");
mkdirSync(OUT, { recursive: true });
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const url = (p) => pathToFileURL(p).href;
const iconSvg = readFileSync(join(ART, "icon.svg"), "utf8");
const iconData = "data:image/svg+xml;base64," + Buffer.from(iconSvg).toString("base64");

const fontCss = `
@font-face { font-family: InterV; src: url("${url(join(FONTS, "inter-latin-wght-normal.woff2"))}") format("woff2"); font-weight: 100 900; }
@font-face { font-family: InterV; src: url("${url(join(FONTS, "inter-cyrillic-wght-normal.woff2"))}") format("woff2"); font-weight: 100 900; unicode-range: U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116; }
* { box-sizing: border-box; }
html, body { margin: 0; background: transparent; }
body { font-family: InterV, "Segoe UI", system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
.window { border-radius: 12px; overflow: hidden; background: #fff; box-shadow: 0 28px 70px rgba(8, 20, 70, .38), 0 6px 18px rgba(8, 20, 70, .18), 0 0 0 1px rgba(0, 0, 0, .10); }
.window.dark { background: #1f1f1f; box-shadow: 0 28px 70px rgba(0, 0, 0, .5), 0 6px 18px rgba(0, 0, 0, .3), 0 0 0 1px rgba(255, 255, 255, .10); }
.titlebar { height: 40px; display: flex; align-items: center; gap: 10px; padding-left: 14px; font: 13px "Segoe UI", system-ui, sans-serif; color: #1b1b1b; background: #f3f3f3; }
.dark .titlebar { background: #202020; color: #f2f2f2; }
.titlebar img { width: 16px; height: 16px; }
.titlebar .sp { flex: 1; }
.titlebar svg { width: 46px; height: 40px; }
.titlebar svg path { stroke: currentColor; stroke-width: 1; fill: none; }
.window > img.shot { display: block; width: 100%; }
`;
const titlebar = `<div class="titlebar"><img src="${iconData}"><span>Versiary</span><span class="sp"></span>
  <svg viewBox="0 0 46 40"><path d="M18 20.5h10"/></svg>
  <svg viewBox="0 0 46 40"><path d="M18.5 15.5h9v9h-9z"/></svg>
  <svg viewBox="0 0 46 40"><path d="M18 15l10 10M28 15L18 25"/></svg></div>`;
const win = (shot, dark, style = "") =>
  `<div class="window ${dark ? "dark" : ""}" style="${style}">${titlebar}<img class="shot" src="${url(join(SHOTS, shot))}"></div>`;

function render(name, w, h, body, extraCss = "") {
  const html = join(ART, `_${name}.html`);
  writeFileSync(html, `<!doctype html><html><head><meta charset="utf-8"><style>${fontCss}${extraCss}</style></head><body>${body}</body></html>`);
  const out = join(OUT, `${name}.png`);
  execFileSync(EDGE, [
    "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
    "--default-background-color=00000000", `--user-data-dir=${join(ART, "edge-profile")}`,
    `--window-size=${w},${h}`, `--screenshot=${out}`, url(html),
  ], { stdio: "ignore" });
  if (!existsSync(out)) throw new Error("not rendered: " + name);
  console.log("rendered", name);
}

// Framed feature screenshots: 1280x800 app shots shown at 1520 px wide.
const W = 1600, PAD = 40, WIN = W - 2 * PAD, H = PAD + 40 + Math.round(WIN * 800 / 1280) + PAD + 30;
for (const [shot, dark] of [
  ["main-light.png", false], ["main-dark.png", true], ["import.png", false], ["project-dark.png", true],
  ["project-light.png", false], ["compare.png", false], ["contents.png", false], ["search.png", false], ["secure-dark.png", true],
]) {
  render(shot.replace(".png", ""), W, H, `<div style="padding:${PAD}px ${PAD}px ${PAD + 30}px">${win(shot, dark)}</div>`);
}

const bgCss = `
.bg { position: absolute; inset: 0; overflow: hidden;
  background: radial-gradient(1200px 600px at 15% -10%, rgba(255,255,255,.22), transparent 60%),
              radial-gradient(900px 600px at 110% 120%, rgba(79,143,247,.55), transparent 60%),
              linear-gradient(135deg, #142670 0%, #2352cf 55%, #3f82f2 100%); }
.bg::after { content: ""; position: absolute; inset: 0; opacity: .18;
  background-image: radial-gradient(rgba(255,255,255,.55) 1px, transparent 1.2px); background-size: 26px 26px;
  mask-image: linear-gradient(180deg, #000 0%, transparent 85%); }
.brand { display: flex; align-items: center; gap: 22px; color: #fff; }
.brand img { filter: drop-shadow(0 10px 24px rgba(5, 15, 60, .45)); }
.name { font-weight: 700; letter-spacing: -.02em; }
.tag { color: rgba(255,255,255,.86); font-weight: 450; }
.pills { display: flex; gap: 10px; flex-wrap: wrap; }
.pill { color: #fff; background: rgba(255,255,255,.14); border: 1px solid rgba(255,255,255,.28); border-radius: 999px; padding: 7px 16px; font-size: 18px; font-weight: 500; backdrop-filter: blur(6px); }
`;

// Hero banner for the top of the README: brand on top, two app windows below, cropped at the bottom.
render("banner", 2000, 1080, `
<div class="bg"></div>
<div style="position:absolute;left:0;right:0;top:70px;display:flex;flex-direction:column;align-items:center;gap:18px">
  <div class="brand"><img src="${iconData}" width="96" height="96"><span class="name" style="font-size:84px">Versiary</span></div>
  <div class="tag" style="font-size:32px">A vault for your backups, game saves and file versions</div>
  <div class="pills" style="margin-top:6px"><span class="pill">Free &amp; open source</span><span class="pill">Windows 10 / 11</span><span class="pill">Works offline</span><span class="pill">English · Русский</span></div>
</div>
${win("main-dark.png", true, "position:absolute;width:1180px;left:150px;top:395px;transform:rotate(-1.2deg)")}
${win("project-light.png", false, "position:absolute;width:1180px;left:670px;top:455px;transform:rotate(1deg)")}
`, bgCss);

// GitHub social preview: 1280x640 (shown when the repository link is shared).
render("social-preview", 1280, 640, `
<div class="bg"></div>
<div style="position:absolute;left:72px;top:150px;width:560px;display:flex;flex-direction:column;gap:22px">
  <div class="brand" style="gap:18px"><img src="${iconData}" width="84" height="84"><span class="name" style="font-size:68px">Versiary</span></div>
  <div class="tag" style="font-size:30px;line-height:1.3">A vault for your backups, game saves and file versions</div>
  <div class="pills"><span class="pill" style="font-size:17px">Free &amp; open source</span><span class="pill" style="font-size:17px">Windows</span></div>
</div>
${win("main-light.png", false, "position:absolute;width:820px;left:640px;top:96px")}
`, bgCss + "body{width:1280px;height:640px;overflow:hidden}");
