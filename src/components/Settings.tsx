import { useState, type FormEvent } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { IconFolderOpen, IconLock, IconReplace, IconShieldCheck } from "@tabler/icons-react";
import { api, errText } from "../api";
import type { Overview, VerifyReport } from "../types";
import { formatSize } from "../format";
import { Button, Field, PasswordInput, ProgressBar, Spinner, useProgress, useToast } from "../ui";
import { loadTheme, saveTheme, type Theme } from "../theme";

export function Settings({ overview, onChanged, onGoSecure }: { overview: Overview; onChanged: () => void; onGoSecure: () => void }) {
  const toast = useToast();
  const [theme, setTheme] = useState<Theme>(loadTheme());
  const [verifying, setVerifying] = useState(false);
  const [report, setReport] = useState<VerifyReport | null>(null);
  const progress = useProgress(["verify"]);
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [newPw2, setNewPw2] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwBusy, setPwBusy] = useState(false);

  const saved = Math.max(0, overview.originalSize - overview.storedSize);

  const changeVault = async () => {
    const dir = await open({ directory: true, title: "Другая папка хранилища" });
    if (typeof dir !== "string") return;
    try {
      const path = await api.openVault(dir);
      toast(`Открыто хранилище: ${path}`);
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
    if (newPw.length < 8) return setPwError("Новый пароль должен быть не короче 8 символов");
    if (newPw !== newPw2) return setPwError("Новые пароли не совпадают");
    setPwBusy(true);
    try {
      await api.secureChangePassword(oldPw, newPw);
      setOldPw("");
      setNewPw("");
      setNewPw2("");
      toast("Мастер-пароль изменён");
    } catch (err) {
      setPwError(errText(err));
    } finally {
      setPwBusy(false);
    }
  };

  return (
    <div className="page">
      <div className="ph" style={{ marginBottom: 14 }}>
        <div>
          <div className="ph-title">Настройки</div>
          <div className="ph-sub">Хранилище, проверка и секретный раздел</div>
        </div>
      </div>

      <div className="card">
        <h3>Хранилище</h3>
        <p className="mono" style={{ userSelect: "text" }}>
          {overview.vaultPath}
        </p>
        <div className="metrics" style={{ marginBottom: 12 }}>
          <div className="metric">
            <div className="metric-label">Проектов</div>
            <div className="metric-value">{overview.projectCount}</div>
          </div>
          <div className="metric">
            <div className="metric-label">Версий</div>
            <div className="metric-value">{overview.versionCount}</div>
          </div>
          <div className="metric">
            <div className="metric-label">Объём оригиналов</div>
            <div className="metric-value">{formatSize(overview.originalSize)}</div>
          </div>
          <div className="metric">
            <div className="metric-label">Занято на диске</div>
            <div className="metric-value">{formatSize(overview.storedSize)}</div>
          </div>
          <div className="metric">
            <div className="metric-label">Сэкономлено</div>
            <div className="metric-value">{formatSize(saved)}</div>
          </div>
        </div>
        <div className="row">
          <Button icon={<IconFolderOpen size={14} />} onClick={() => api.revealVault().catch((e) => toast(errText(e), "error"))}>
            Открыть в проводнике
          </Button>
          <Button icon={<IconReplace size={14} />} onClick={changeVault}>
            Открыть другое хранилище
          </Button>
        </div>
      </div>

      <div className="card">
        <h3>Проверка целостности</h3>
        <p>Пересчитывает контрольные суммы всех файлов в хранилище и убирает остатки прерванных импортов.</p>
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
              Проверено объектов: {report.checked}. В порядке: {report.ok}.
              {report.orphansRemoved > 0 && ` Удалено ненужных: ${report.orphansRemoved}.`}
            </span>
            {report.skipped > 0 && <span>Зашифрованных пропущено: {report.skipped} — открой «Секретное», чтобы проверить и их.</span>}
            {report.missing.map((m) => (
              <span key={`m-${m}`}>Отсутствует: {m}</span>
            ))}
            {report.corrupted.map((m) => (
              <span key={`c-${m}`}>Повреждён: {m}</span>
            ))}
          </div>
        )}
        <Button icon={verifying ? <Spinner /> : <IconShieldCheck size={14} />} onClick={verify} disabled={verifying}>
          Проверить
        </Button>
      </div>

      <div className="card">
        <h3>Секретный раздел</h3>
        {!overview.secureConfigured ? (
          <>
            <p>Мастер-пароль ещё не создан.</p>
            <Button onClick={onGoSecure}>Создать мастер-пароль</Button>
          </>
        ) : !overview.secureUnlocked ? (
          <>
            <p>Раздел заблокирован. Автоматически блокируется после 15 минут бездействия и при закрытии приложения.</p>
            <Button onClick={onGoSecure}>Открыть раздел</Button>
          </>
        ) : (
          <>
            <p>Раздел открыт. Автоматически заблокируется после 15 минут бездействия.</p>
            <Button
              icon={<IconLock size={14} />}
              onClick={async () => {
                await api.secureLock();
                onChanged();
              }}
            >
              Заблокировать сейчас
            </Button>
            <form className="stack" style={{ marginTop: 16, maxWidth: 420 }} onSubmit={changePassword}>
              <Field label="Текущий мастер-пароль">
                <PasswordInput value={oldPw} onChange={setOldPw} autoComplete="current-password" />
              </Field>
              <div className="grid2">
                <Field label="Новый">
                  <PasswordInput value={newPw} onChange={setNewPw} autoComplete="new-password" />
                </Field>
                <Field label="Ещё раз">
                  <PasswordInput value={newPw2} onChange={setNewPw2} autoComplete="new-password" />
                </Field>
              </div>
              {pwError && <span className="error-text">{pwError}</span>}
              <div>
                <Button type="submit" disabled={pwBusy || !oldPw || !newPw} icon={pwBusy ? <Spinner /> : undefined}>
                  Сменить пароль
                </Button>
              </div>
            </form>
          </>
        )}
      </div>

      <div className="card">
        <h3>Оформление</h3>
        <div className="segmented" role="radiogroup" aria-label="Тема">
          {(
            [
              ["system", "Как в системе"],
              ["dark", "Тёмная"],
              ["light", "Светлая"],
            ] as [Theme, string][]
          ).map(([k, label]) => (
            <button
              key={k}
              role="radio"
              aria-checked={theme === k}
              className={theme === k ? "on" : ""}
              onClick={() => {
                setTheme(k);
                saveTheme(k);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <p className="hint">
        Versiary 0.1.0 · файлы хранятся как есть (zip остаётся zip), одинаковые файлы — один раз. Оригиналы при импорте не
        удаляются.
      </p>
    </div>
  );
}
