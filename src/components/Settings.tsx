import { useEffect, useState, type FormEvent } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { getVersion } from "@tauri-apps/api/app";
import { IconDownload, IconFolderOpen, IconLock, IconRefresh, IconReplace, IconShieldCheck } from "@tabler/icons-react";
import { api, errText } from "../api";
import type { AppStatus, Overview, VerifyReport } from "../types";
import { formatSize } from "../format";
import { t, type Lang } from "../i18n";
import { Button, Field, PasswordInput, ProgressBar, Spinner, useProgress, useToast } from "../ui";
import { loadTheme, saveTheme, type Theme } from "../theme";
import { autoCheckEnabled, checkForUpdate, setAutoCheck, type UpdateInfo } from "../updates";

/** Language names are shown in their own language. */
const LANGUAGES: [Lang, string][] = [["en", "English"], ["ru", "Русский"]]; // i18n-ignore

export function Settings({
  overview,
  status,
  lang,
  onLanguageChange,
  onChanged,
  onGoSecure,
}: {
  overview: Overview;
  status: AppStatus;
  lang: Lang;
  onLanguageChange: (lang: Lang) => void;
  onChanged: () => void;
  onGoSecure: () => void;
}) {
  const toast = useToast();
  const [theme, setTheme] = useState<Theme>(loadTheme());
  const [version, setVersion] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [report, setReport] = useState<VerifyReport | null>(null);
  const progress = useProgress(["verify"]);
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [newPw2, setNewPw2] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwBusy, setPwBusy] = useState(false);

  const [checking, setChecking] = useState(false);
  const [autoUpdates, setAutoUpdates] = useState(autoCheckEnabled());
  const [updateResult, setUpdateResult] = useState<
    { kind: "latest" } | { kind: "error" } | { kind: "newer"; info: UpdateInfo } | null
  >(null);

  useEffect(() => {
    getVersion().then(setVersion).catch(() => {});
  }, []);

  const checkUpdates = async () => {
    setChecking(true);
    setUpdateResult(null);
    try {
      const r = await checkForUpdate();
      setUpdateResult(r.newer ? { kind: "newer", info: r.latest } : { kind: "latest" });
    } catch {
      setUpdateResult({ kind: "error" });
    } finally {
      setChecking(false);
    }
  };

  const saved = Math.max(0, overview.originalSize - overview.storedSize);

  const changeVault = async () => {
    const dir = await open({ directory: true, title: t("Another vault folder") });
    if (typeof dir !== "string") return;
    try {
      const path = await api.openVault(dir);
      toast(t("Opened vault: {path}", { path }));
      onChanged();
    } catch (e) {
      toast(errText(e), "error");
    }
  };

  const verify = async () => {
    setVerifying(true);
    setReport(null);
    try {
      setReport(await api.verify());
      onChanged();
    } catch (e) {
      toast(errText(e), "error");
    } finally {
      setVerifying(false);
    }
  };

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwError(null);
    if (newPw.length < 8) return setPwError(t("The new password must be at least 8 characters long"));
    if (newPw !== newPw2) return setPwError(t("The new passwords don't match"));
    setPwBusy(true);
    try {
      await api.secureChangePassword(oldPw, newPw);
      setOldPw("");
      setNewPw("");
      setNewPw2("");
      toast(t("Master password changed"));
    } catch (err) {
      setPwError(errText(err));
    } finally {
      setPwBusy(false);
    }
  };

  const segmented = <T extends string>(value: T, options: [T, string][], onPick: (v: T) => void, label: string) => (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([k, text]) => (
        <button key={k} role="radio" aria-checked={value === k} className={value === k ? "on" : ""} onClick={() => onPick(k)}>
          {text}
        </button>
      ))}
    </div>
  );

  return (
    <div className="page">
      <div className="ph" style={{ marginBottom: 14 }}>
        <div>
          <div className="ph-title">{t("Settings")}</div>
          <div className="ph-sub">{t("Vault, language, integrity and the secure section")}</div>
        </div>
      </div>

      <div className="card">
        <h3>{t("Language")}</h3>
        <p>{t("The interface language. English is the default.")}</p>
        {segmented<Lang>(lang, LANGUAGES, onLanguageChange, t("Language"))}
      </div>

      <div className="card">
        <h3>{t("Vault")}</h3>
        <p className="mono" style={{ userSelect: "text" }}>
          {overview.vaultPath}
        </p>
        <div className="metrics" style={{ marginBottom: 12 }}>
          <div className="metric">
            <div className="metric-label">{t("Projects")}</div>
            <div className="metric-value">{overview.projectCount}</div>
          </div>
          <div className="metric">
            <div className="metric-label">{t("Versions")}</div>
            <div className="metric-value">{overview.versionCount}</div>
          </div>
          <div className="metric">
            <div className="metric-label">{t("Original size")}</div>
            <div className="metric-value">{formatSize(overview.originalSize)}</div>
          </div>
          <div className="metric">
            <div className="metric-label">{t("Used on disk")}</div>
            <div className="metric-value">{formatSize(overview.storedSize)}</div>
          </div>
          <div className="metric">
            <div className="metric-label">{t("Saved")}</div>
            <div className="metric-value">{formatSize(saved)}</div>
          </div>
        </div>
        <div className="row">
          <Button icon={<IconFolderOpen size={14} />} onClick={() => api.revealVault().catch((e) => toast(errText(e), "error"))}>
            {t("Show in Explorer")}
          </Button>
          <Button icon={<IconReplace size={14} />} onClick={changeVault}>
            {t("Open another vault")}
          </Button>
        </div>
      </div>

      <div className="card">
        <h3>{t("Integrity check")}</h3>
        <p>{t("Recalculates the checksums of all files in the vault and removes leftovers of interrupted imports.")}</p>
        {verifying && progress && (
          <div style={{ marginBottom: 10 }}>
            <div className="progress-label">
              <span>{progress.label}</span>
              <span>
                {formatSize(progress.done)} / {formatSize(progress.total)}
              </span>
            </div>
            <ProgressBar value={progress.total ? progress.done / progress.total : 0} />
          </div>
        )}
        {report && (
          <div className={`banner ${report.missing.length || report.corrupted.length ? "tone-danger" : "tone-success"}`} style={{ flexDirection: "column", gap: 4 }}>
            <span>
              {t("Objects checked: {n}. OK: {ok}.", { n: report.checked, ok: report.ok })}
              {report.orphansRemoved > 0 && ` ${t("Unused removed: {n}.", { n: report.orphansRemoved })}`}
            </span>
            {report.skipped > 0 && <span>{t("Encrypted skipped: {n} — unlock Secure to check them too.", { n: report.skipped })}</span>}
            {report.missing.map((m) => (
              <span key={`m-${m}`}>{t("Missing: {name}", { name: m })}</span>
            ))}
            {report.corrupted.map((m) => (
              <span key={`c-${m}`}>{t("Damaged: {name}", { name: m })}</span>
            ))}
          </div>
        )}
        <Button icon={verifying ? <Spinner /> : <IconShieldCheck size={14} />} onClick={verify} disabled={verifying}>
          {t("Check")}
        </Button>
      </div>

      <div className="card">
        <h3>{t("Secure section")}</h3>
        {!overview.secureConfigured ? (
          <>
            <p>{t("No master password has been set yet.")}</p>
            <Button onClick={onGoSecure}>{t("Create a master password")}</Button>
          </>
        ) : !overview.secureUnlocked ? (
          <>
            <p>{t("The section is locked. It locks automatically after 15 minutes of inactivity and when the app closes.")}</p>
            <Button onClick={onGoSecure}>{t("Unlock the section")}</Button>
          </>
        ) : (
          <>
            <p>{t("The section is unlocked. It locks automatically after 15 minutes of inactivity.")}</p>
            <Button
              icon={<IconLock size={14} />}
              onClick={async () => {
                await api.secureLock();
                onChanged();
              }}
            >
              {t("Lock now")}
            </Button>
            <form className="stack" style={{ marginTop: 16, maxWidth: 420 }} onSubmit={changePassword}>
              <Field label={t("Current master password")}>
                <PasswordInput value={oldPw} onChange={setOldPw} autoComplete="current-password" />
              </Field>
              <div className="grid2">
                <Field label={t("New")}>
                  <PasswordInput value={newPw} onChange={setNewPw} autoComplete="new-password" />
                </Field>
                <Field label={t("Repeat")}>
                  <PasswordInput value={newPw2} onChange={setNewPw2} autoComplete="new-password" />
                </Field>
              </div>
              {pwError && <span className="error-text">{pwError}</span>}
              <div>
                <Button type="submit" disabled={pwBusy || !oldPw || !newPw} icon={pwBusy ? <Spinner /> : undefined}>
                  {t("Change password")}
                </Button>
              </div>
            </form>
          </>
        )}
      </div>

      <div className="card">
        <h3>{t("Appearance")}</h3>
        {segmented<Theme>(
          theme,
          [
            ["system", t("System")],
            ["dark", t("Dark")],
            ["light", t("Light")],
          ],
          (k) => {
            setTheme(k);
            saveTheme(k);
          },
          t("Theme"),
        )}
      </div>

      <div className="card">
        <h3>{t("Updates")}</h3>
        <p>{t("You have version {v}. Versiary asks GitHub only for the number of the latest version; nothing about you or your files is sent.", { v: version })}</p>
        <div className="row" style={{ alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <Button icon={checking ? <Spinner /> : <IconRefresh size={14} />} onClick={checkUpdates} disabled={checking}>
            {t("Check for updates")}
          </Button>
          {updateResult?.kind === "latest" && <span className="hint">{t("You have the latest version.")}</span>}
          {updateResult?.kind === "error" && <span className="error-text">{t("Couldn't check for updates — check the internet connection.")}</span>}
          {updateResult?.kind === "newer" && (
            <>
              <span>{t("Versiary {v} is available", { v: updateResult.info.version })}</span>
              <Button variant="primary" icon={<IconDownload size={14} />} onClick={() => api.openReleasePage(updateResult.info.url).catch((e) => toast(errText(e), "error"))}>
                {t("Download")}
              </Button>
            </>
          )}
        </div>
        <label className="check" style={{ marginTop: 10 }}>
          <input
            type="checkbox"
            checked={autoUpdates}
            onChange={(e) => {
              setAutoCheck(e.target.checked);
              setAutoUpdates(e.target.checked);
            }}
          />
          {t("Check for updates automatically (once a day)")}
        </label>
      </div>

      <div className="card">
        <h3>{status.portable ? t("Portable mode") : t("Installed mode")}</h3>
        <p>
          {status.portable
            ? t("Settings and interface data are kept in the “data” folder next to Versiary.exe. The whole folder can be moved to another drive or computer.")
            : t("Settings are kept in your Windows profile; updating or reinstalling the app doesn't touch them or the vault.")}
        </p>
        {status.configPath && (
          <p className="mono" style={{ userSelect: "text", margin: 0 }}>
            {status.configPath}
          </p>
        )}
      </div>

      <p className="hint">
        Versiary {version} · {t("files are stored as they are (a zip stays a zip), identical files are stored once. Originals are never deleted on import.")}
      </p>
    </div>
  );
}
