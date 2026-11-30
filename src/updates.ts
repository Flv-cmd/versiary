import { getVersion } from "@tauri-apps/api/app";
import { compareVersions, versionFromTag } from "./version";

// Update check: asks GitHub for the latest release (one small request, at most once a day when automatic).
// Nothing about the user or the vault is sent. Downloading and installing stay manual.

const API = "https://api.github.com/repos/Flv-cmd/versiary/releases/latest";
const KEY = "versiary-updates";
const DAY = 24 * 60 * 60 * 1000;

export interface UpdateInfo {
  version: string;
  url: string;
}
interface Prefs {
  auto: boolean;
  lastCheck: number;
  latest: UpdateInfo | null;
  dismissed: string | null;
}

function loadPrefs(): Prefs {
  const base: Prefs = { auto: true, lastCheck: 0, latest: null, dismissed: null };
  try {
    return { ...base, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return base;
  }
}
function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Storage unavailable: the check still works, it just isn't remembered.
  }
}

export const autoCheckEnabled = () => loadPrefs().auto;
export const setAutoCheck = (auto: boolean) => savePrefs({ ...loadPrefs(), auto });
export const dismissUpdate = (version: string) => savePrefs({ ...loadPrefs(), dismissed: version });

async function fetchLatest(): Promise<UpdateInfo> {
  const r = await fetch(API, { headers: { Accept: "application/vnd.github+json" }, cache: "no-store" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  const version = versionFromTag(String(j.tag_name ?? ""));
  const url = String(j.html_url ?? "");
  if (!version || !url.startsWith("https://github.com/Flv-cmd/versiary/releases/")) throw new Error("unexpected answer");
  return { version, url };
}

/** Checks right now (the Settings button). */
export async function checkForUpdate(): Promise<{ current: string; latest: UpdateInfo; newer: boolean }> {
  const [current, latest] = await Promise.all([getVersion(), fetchLatest()]);
  savePrefs({ ...loadPrefs(), lastCheck: Date.now(), latest });
  return { current, latest, newer: compareVersions(latest.version, current) > 0 };
}

/** On start: checks at most once a day; returns a newer version that the user hasn't hidden yet. */
export async function autoCheck(): Promise<UpdateInfo | null> {
  const prefs = loadPrefs();
  if (!prefs.auto) return null;
  const current = await getVersion();
  let latest = prefs.latest;
  if (Date.now() - prefs.lastCheck > DAY) {
    try {
      latest = (await checkForUpdate()).latest;
    } catch {
      // Offline or GitHub unavailable: try again next time.
    }
  }
  if (latest && compareVersions(latest.version, current) > 0 && prefs.dismissed !== latest.version) return latest;
  return null;
}
