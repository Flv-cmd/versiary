// Every interface string must have a Russian translation, and no Russian text may be
// left hard-coded in the UI (English is the base language).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { RU } from "../src/i18n-ru.ts";

const SRC = path.join(import.meta.dirname, "..", "src");

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) return sourceFiles(p);
    return /\.(ts|tsx)$/.test(f) ? [p] : [];
  });
}

function usedKeys(): Map<string, string> {
  const keys = new Map<string, string>();
  for (const file of sourceFiles(SRC)) {
    const text = fs.readFileSync(file, "utf8");
    for (const m of text.matchAll(/\bt\(\s*"((?:[^"\\]|\\.)*)"/g)) {
      keys.set(JSON.parse(`"${m[1]}"`), path.relative(SRC, file));
    }
  }
  return keys;
}

test("every t() key has a Russian translation", () => {
  const missing = [...usedKeys()].filter(([k]) => !(k in RU));
  if (missing.length) {
    console.log("Missing translations:\n" + missing.map(([k, f]) => `  ${JSON.stringify(k)}  (${f})`).join("\n"));
  }
  assert.equal(missing.length, 0, `${missing.length} keys have no Russian translation`);
});

test("the Russian dictionary has no stale keys", () => {
  const used = usedKeys();
  const stale = Object.keys(RU).filter((k) => !used.has(k));
  assert.deepEqual(stale, [], "keys in i18n-ru.ts that the UI no longer uses");
});

test("placeholders match between English and Russian", () => {
  const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const [en, ru] of Object.entries(RU)) {
    assert.deepEqual(vars(ru), vars(en), `placeholders differ for ${JSON.stringify(en)}`);
  }
});

test("no hard-coded Russian text in the interface", () => {
  // parse.ts and ui.tsx contain Russian words only inside regexes that recognise file names and tags.
  // format.ts holds the Russian size units; lines marked "i18n-ignore" are intentional.
  const allowed = new Set(["parse.ts", "ui.tsx", "i18n-ru.ts", "i18n.ts", "format.ts"]);
  const hits: string[] = [];
  for (const file of sourceFiles(SRC)) {
    if (allowed.has(path.basename(file))) continue;
    fs.readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (/[А-Яа-яЁё]/.test(line) && !/^\s*(\/\/|\*|\/\*)/.test(line) && !line.includes("i18n-ignore")) hits.push(`${path.relative(SRC, file)}:${i + 1}: ${line.trim()}`);
      });
  }
  assert.deepEqual(hits, []);
});
