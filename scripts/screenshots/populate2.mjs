import { connect } from "./cdp.mjs";
const c = await connect();
const B = "V:\\Backups2\\";
const ov = await c.invoke("get_overview");
const cat = Object.fromEntries(ov.categories.map((x) => [x.builtin || x.name, x.id]));
async function project(category, name, icon, description = "") {
  const id = await c.invoke("create_project", { categoryId: cat[category], name, icon });
  if (description) await c.invoke("update_project", { id, name, icon, description, categoryId: cat[category] });
  return id;
}
async function add(projectId, file, versionDate, { label = "", note = "", tags = [], starred = false } = {}) {
  const r = await c.invoke("import_items", {
    items: [{ path: B + file, projectId, newProjectName: null, newProjectCategoryId: null, label, versionDate, note, tags, starred, password: null }],
  });
  if (r.errors.length) throw new Error(file + ": " + r.errors.join("; "));
}
let p = await project("sites", "travel-blog", "world");
await add(p, "travel-blog 10.02.2026.zip", "2026-02-10");
await add(p, "travel-blog 21.07.2026 (new theme).zip", "2026-07-21", { note: "new theme", starred: true });
p = await project("sites", "landing-page", "code");
await add(p, "landing-page 14.05.2026.zip", "2026-05-14");
p = await project("extensions", "Read Later", "puzzle");
await add(p, "Read-Later-v0.9.zip", "2026-03-28", { label: "v0.9", tags: ["beta"] });
await add(p, "Read-Later-v1.0.zip", "2026-05-02", { label: "v1.0", tags: ["release"] });
p = await project("saves", "Pixel Farm", "device-gamepad-2");
await add(p, "Pixel Farm saves 03.03.2026.zip", "2026-03-03");
await add(p, "Pixel Farm saves 19.06.2026 (year 3).zip", "2026-06-19", { note: "year 3" });
p = await project("exports", "Chat history", "message-chatbot");
await add(p, "chat history export 12.08.2026.zip", "2026-08-12");
p = await project("Photos", "Phone camera roll", "device-mobile");
await add(p, "Phone camera roll 2026.zip", "2026-09-01");
p = await project("Documents", "Tax documents", "briefcase");
await add(p, "Tax documents 2025", "2026-04-15", { label: "2025" });
p = await project("misc", "Laptop dotfiles", "terminal");
await add(p, "Laptop dotfiles 01.09.2026", "2026-09-01");
console.log("projects now:", (await c.invoke("get_overview")).projectCount);
c.close();
