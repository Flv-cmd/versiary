/** Version helpers (no Tauri imports, so the Node tests can load this file). */

/** "v0.1.3" → "0.1.3"; anything that isn't a dotted number gives null. */
export function versionFromTag(tag: string): string | null {
  const m = /^v?(\d+(?:\.\d+){0,3})$/i.exec(tag.trim());
  return m ? m[1] : null;
}

/** Compares dotted versions numerically: 1 if a is newer, -1 if older, 0 if equal ("0.1.10" > "0.1.9"). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}
