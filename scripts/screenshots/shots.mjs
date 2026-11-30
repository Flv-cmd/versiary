// Takes the README screenshots from the running demo app (CDP on 9333). Usage: node shots.mjs [step...]
import { connect } from "./cdp.mjs";
const c = await connect();
const only = process.argv.slice(2);
const want = (name) => only.length === 0 || only.includes(name);
const dir = "shots/";

await c.viewport(1280, 800, 2);

async function theme(t) {
  await c.ev(`localStorage.setItem("versiary-theme", ${JSON.stringify(t)})`);
  await c.send("Page.reload");
  await c.wait(2500);
}
const nav = async (label) => { await c.clickText(label, ".sidebar", "button"); await c.wait(900); };
const openProject = async (name) => {
  await c.ev(`(() => { const b = [...document.querySelectorAll('.pcard')].find(e => e.querySelector('.pcard-name')?.textContent.trim() === ${JSON.stringify(name)}); if (!b) throw new Error('no project ${name}'); b.click(); })()`);
  await c.wait(1200);
};
const expandCard = async (i = 0) => {
  await c.ev(`(() => { const v = document.querySelectorAll('.vcard')[${i}]; if (!v.classList.contains('expanded')) v.click(); })()`);
  await c.wait(700);
};
const cardButton = async (label) => { await c.clickText(label, ".vcard.expanded", "button"); await c.wait(1500); };
const closeModal = async () => {
  await c.ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await c.wait(600);
};
const type = async (selector, text) => {
  await c.ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(text)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`);
  await c.wait(1500);
};
const top = () => c.ev(`document.querySelectorAll('*').forEach(e => { if (e.scrollTop) e.scrollTop = 0; })`);

await theme("light");
if (want("main-light")) { await nav("All"); await top(); await c.shot(dir + "main-light.png"); }

if (want("import")) {
  const files = ["Holiday photos 14.08.2026 (Italy).zip", "Budget 2026 v3 (final).xlsx", "Wedding video 12.06.2026.mp4"].map((s) => `V:\\Backups\\${s}`);
  await nav("All");
  await c.invoke("plugin:event|emit", { event: "tauri://drag-drop", payload: { paths: files, position: { x: 640, y: 400 } } });
  await c.wait(2000);
  await c.shot(dir + "import.png");
  if (!only.includes("no-commit")) {
    await c.ev(`(() => { const b = [...document.querySelectorAll('.modal-foot button')].pop(); b.click(); return b.textContent; })()`);
    await c.wait(3000);
  }
}

if (want("project-light")) { await nav("All"); await openProject("portfolio-site"); await expandCard(0); await top(); await c.shot(dir + "project-light.png"); }
if (want("compare")) { await nav("All"); await openProject("portfolio-site"); await expandCard(0); await cardButton("Compare"); await c.shot(dir + "compare.png"); await closeModal(); }
if (want("contents")) {
  await nav("All"); await openProject("portfolio-site"); await expandCard(0); await cardButton("Contents");
  for (let pass = 0; pass < 4; pass++) {
    await c.ev(`(() => { window.__opened = window.__opened || new Set();
      for (const r of document.querySelectorAll('.modal .tree-row.dir')) { const k = r.textContent; if (!window.__opened.has(k)) { window.__opened.add(k); r.click(); } } })()`);
    await c.wait(300);
  }
  await c.shot(dir + "contents.png"); await closeModal(); await c.ev(`window.__opened = null`);
}
if (want("search")) { await nav("All"); await type(".search input", "gallery"); await c.shot(dir + "search.png"); await c.ev(`(() => { const el = document.querySelector('.search input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ''); el.dispatchEvent(new Event('input', { bubbles: true })); })()`); }

if (only.length === 0 || only.some((s) => s.endsWith("-dark"))) {
  await theme("dark");
  if (want("main-dark")) { await nav("All"); await top(); await c.shot(dir + "main-dark.png"); }
  if (want("project-dark")) { await nav("All"); await openProject("portfolio-site"); await expandCard(0); await top(); await c.shot(dir + "project-dark.png"); }
  if (want("secure-dark")) { await nav("Secure"); await c.shot(dir + "secure-dark.png"); }
  if (want("settings-dark")) { await nav("Settings"); await c.shot(dir + "settings-dark.png"); }
  await theme("light");
}
console.log("done");
c.close();
