// Тесты разбора имён бэкапов. Запуск: npm test (Node сам убирает типы TypeScript).
import { test } from "node:test";
import assert from "node:assert/strict";
import { categoryForHint, parseName, splitTags } from "../src/parse.ts";

const cases: [string, boolean, Partial<ReturnType<typeof parseName>>][] = [
  // Типичные имена бэкапов.
  [
    "mylinks backup 07.07.2026 (repaired with cloude code, ещё правки).zip",
    false,
    { project: "mylinks", date: "2026-07-07", tags: ["Claude"], note: "repaired with cloude code, ещё правки", hint: "sites" },
  ],
  [
    "mylinks backup 20.01.2026 (Ласт версия до клауде, работает).zip",
    false,
    { project: "mylinks", date: "2026-01-20", tags: ["before Claude"], starred: true },
  ],
  ["site backup 01.02.2026 (pre-claude, working).zip", false, { project: "site", tags: ["before Claude"], starred: true }],
  ["example.pro 19.10.25.zip", false, { project: "example.pro", date: "2025-10-19", hint: "sites", note: "" }],
  ["example.com 09.04.26.zip", false, { project: "example.com", date: "2026-04-09", hint: "sites" }],
  ["example.org 19.10.25.zip", false, { project: "example.org", date: "2025-10-19" }],
  ["chatgpt export 26.06.2025 (full history).rar", false, { project: "chatgpt export", date: "2025-06-26", note: "full history", hint: "exports" }],
  ["Emergency Kit 1Password (old laptop).7z", false, { project: "Emergency Kit 1Password", note: "old laptop", hint: "secure", date: null }],
  ["facebook-JaneDoe-17.07.2025.7z", false, { project: "facebook-JaneDoe", date: "2025-07-17", hint: "exports" }],
  ["upload cloude version final 11.07.26.zip", false, { date: "2026-07-11", label: "final", tags: ["Claude"] }],
  ["Skyforge saves 02.04.2026 (before final boss).zip", false, { project: "Skyforge saves", date: "2026-04-02", label: "", note: "before final boss", hint: "saves" }],
  ["Thesis 15.08.2026 (final)", true, { project: "Thesis", date: "2026-08-15", label: "final", note: "" }],
  ["report (final version).docx", false, { project: "report", label: "final", note: "" }],
  ["Budget 2026 v3 (final).xlsx", false, { project: "Budget 2026", label: "v3 final", note: "" }],
  ["Page-Scraper-v1.2.0 (Claude).zip", false, { project: "Page-Scraper", label: "v1.2.0", tags: ["Claude"], note: "" }],
  ["tab-cleaner v4 Claude)", true, { project: "tab-cleaner", label: "v4", tags: ["Claude"] }],
  ["Saves (games)", true, { project: "Saves", note: "games", hint: "saves" }],
  ["Link Checker extension (Claude)", true, { project: "Link Checker extension", tags: ["Claude"], hint: "extensions" }],
  ["demo.now.sh", false, { project: "demo.now" }],
  ["Work Laptop backup.rar", false, { project: "Work Laptop" }],
  ["site.rar", false, { project: "site", hint: "sites" }],
  ["all.zip", false, { project: "all", date: null, label: "" }],
  ["holiday-photo.png", false, { project: "holiday-photo" }],
  // Граничные случаи.
  ["backup 2025-03-04.zip", false, { project: "backup", date: "2025-03-04" }],
  ["report 32.13.2025.zip", false, { date: null }],
  ["project_v2.1_15-08-2024.tar.gz", false, { project: "project", label: "v2.1", date: "2024-08-15" }],
  ["Папка с проектом 01.02.2024", true, { project: "Папка с проектом", date: "2024-02-01" }],
  ["", false, { project: "" }],
];

for (const [name, isDir, expected] of cases) {
  test(`parseName: ${name || "(пусто)"}`, () => {
    const got = parseName(name, isDir);
    for (const [k, v] of Object.entries(expected)) {
      assert.deepEqual((got as Record<string, unknown>)[k], v, `${k} для «${name}»`);
    }
  });
}

test("generated tags follow the interface language", () => {
  const name = "mylinks backup 20.01.2026 (Ласт версия до клауде, работает).zip";
  assert.deepEqual(parseName(name, false, "en").tags, ["before Claude"]);
  assert.deepEqual(parseName(name, false, "ru").tags, ["до Claude"]);
});

test("categoryForHint выбирает категорию по иконке и секретность", () => {
  const cats = [
    { id: 1, name: "", icon: "world", secure: false, projectCount: 0, builtin: "sites" },
    { id: 2, name: "", icon: "puzzle", secure: false, projectCount: 0, builtin: "extensions" },
    { id: 5, name: "", icon: "box", secure: false, projectCount: 0, builtin: "misc" },
    { id: 6, name: "", icon: "lock", secure: true, projectCount: 0, builtin: "secure" },
  ];
  assert.equal(categoryForHint("sites", cats)?.id, 1);
  assert.equal(categoryForHint("secure", cats)?.id, 6);
  assert.equal(categoryForHint("saves", cats), undefined);
  assert.equal(categoryForHint("misc", cats)?.id, 5);
});

test("splitTags убирает пустые и повторы без учёта регистра", () => {
  assert.deepEqual(splitTags(" Claude, claude ,, до Claude ,final"), ["Claude", "до Claude", "final"]);
  assert.deepEqual(splitTags(""), []);
});

test("parseName не зависает на длинных злонамеренных именах", () => {
  const evil = "a".repeat(5000) + "(" + "(".repeat(2000) + "1.1.1".repeat(500);
  const t = Date.now();
  parseName(evil, false);
  assert.ok(Date.now() - t < 500, "разбор занял слишком долго");
});
