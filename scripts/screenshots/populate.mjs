// Fills a fresh portable Versiary (running with CDP on 9333) with the fictional demo backups from V:\Backups.
import { connect } from "./cdp.mjs";

const c = await connect();
const B = "V:\\Backups\\";
const DEMO_MASTER = "demo-master-2026"; // throwaway test value for this demo vault only

await c.invoke("open_vault", { path: "V:\\Versiary\\data\\vault" });
await c.send("Page.reload");
await c.wait(2500);
let ov = await c.invoke("get_overview");
const cat = Object.fromEntries(ov.categories.filter((x) => x.builtin).map((x) => [x.builtin, x.id]));
cat.photos = await c.invoke("create_category", { name: "Photos", icon: "photo" });
cat.docs = await c.invoke("create_category", { name: "Documents", icon: "briefcase" });
await c.invoke("secure_setup", { password: DEMO_MASTER });

async function project(category, name, icon, description) {
  const id = await c.invoke("create_project", { categoryId: cat[category], name, icon });
  await c.invoke("update_project", { id, name, icon, description, categoryId: cat[category] });
  return id;
}
async function add(projectId, file, versionDate, { label = "", note = "", tags = [], starred = false } = {}) {
  const r = await c.invoke("import_items", {
    items: [{ path: B + file, projectId, newProjectName: null, newProjectCategoryId: null, label, versionDate, note, tags, starred, password: null }],
  });
  if (r.errors.length) throw new Error(file + ": " + r.errors.join("; "));
}

const site = await project("sites", "portfolio-site", "world", "My portfolio — a static HTML/CSS site with a photo gallery.");
await add(site, "portfolio-site backup 12.01.2026.zip", "2026-01-12");
await add(site, "portfolio-site backup 03.03.2026 (new gallery).zip", "2026-03-03", { note: "new gallery", tags: ["gallery"] });
await add(site, "portfolio-site backup 18.05.2026 (before redesign, working).zip", "2026-05-18", { note: "before redesign", starred: true });
await add(site, "portfolio-site backup 02.09.2026 (redesign).zip", "2026-09-02", { note: "redesign", tags: ["redesign"] });

const ext = await project("extensions", "Tab Cleaner", "brand-chrome", "Chrome extension that closes stale tabs.");
await add(ext, "Tab-Cleaner-v1.0.0.zip", "2026-02-20", { label: "v1.0.0", tags: ["release"] });
await add(ext, "Tab-Cleaner-v1.1.0.zip", "2026-04-11", { label: "v1.1.0", note: "options page", tags: ["release"] });
await add(ext, "Tab-Cleaner-v1.2.0 (Claude).zip", "2026-06-30", { label: "v1.2.0", note: "auto-clean rules", tags: ["release"], starred: true });

const takeout = await project("exports", "Google Takeout", "database-export", "Mail, Drive, Calendar and Contacts.");
await add(takeout, "google takeout 05.01.2026.zip", "2026-01-05");

const thesis = await project("docs", "Thesis", "book", "Master's thesis: chapters, figures and references.");
await add(thesis, "Thesis 01.06.2026", "2026-06-01", { note: "chapters 1–3" });
await add(thesis, "Thesis 15.08.2026 (final)", "2026-08-15", { label: "final", starred: true });

const photos = await project("photos", "Family photos", "camera", "");
await add(photos, "Family photos 2025.7z", "2025-12-31", { note: "summer, winter, birthday" });

const codes = await project("secure", "Recovery codes", "key", "Backup codes for two-factor sign-in.");
await add(codes, "Recovery codes 2026.txt", "2026-09-10");
const pw = await project("secure", "Password export", "shield-lock", "");
await add(pw, "Password export (old laptop).csv", "2026-09-10", { note: "old laptop" });

ov = await c.invoke("get_overview");
console.log("projects:", ov.projectCount, "categories:", ov.categories.map((x) => `${x.name || x.builtin}=${x.projectCount}`).join(", "));
c.close();
