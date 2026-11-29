import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { IconArchive, IconFolderOpen } from "@tabler/icons-react";
import { api, errText } from "../api";
import { Button, Spinner } from "../ui";

export function Welcome({ lastPath, onOpened }: { lastPath: string | null; onOpened: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const choose = async () => {
    setError(null);
    const dir = await open({ directory: true, title: "Папка для хранилища" });
    if (typeof dir !== "string") return;
    setBusy(true);
    try {
      await api.openVault(dir);
      onOpened();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="center-screen">
      <div className="gate">
        <div className="tile tone-accent">
          <IconArchive size={26} aria-hidden />
        </div>
        <h2>Versiary</h2>
        <p>
          Выбери папку для хранилища, лучше на HDD. Туда будут копироваться бэкапы, а оригиналы останутся на своих
          местах. Если папка не пустая, хранилище создастся в подпапке «Versiary».
        </p>
        {lastPath && (
          <div className="banner tone-warning" style={{ textAlign: "left" }}>
            Не удалось открыть прошлое хранилище: {lastPath}. Возможно, диск не подключён.
          </div>
        )}
        <Button variant="primary" size="md" icon={busy ? <Spinner /> : <IconFolderOpen size={16} />} onClick={choose} disabled={busy}>
          Выбрать папку
        </Button>
        {error && (
          <p className="error-text" style={{ marginTop: 12 }}>
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
