import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { IconArchive, IconDeviceUsb, IconFolderOpen } from "@tabler/icons-react";
import { api, errText } from "../api";
import type { AppStatus } from "../types";
import { t } from "../i18n";
import { Button, Spinner } from "../ui";

export function Welcome({ status, onOpened }: { status: AppStatus; onOpened: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openAt = async (dir: string) => {
    setBusy(true);
    setError(null);
    try {
      await api.openVault(dir);
      onOpened();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const choose = async () => {
    const dir = await open({ directory: true, title: t("Folder for the vault") });
    if (typeof dir === "string") await openAt(dir);
  };

  return (
    <div className="center-screen">
      <div className="gate">
        <div className="tile tone-accent">
          <IconArchive size={26} aria-hidden />
        </div>
        <h2>Versiary</h2>
        {status.portable ? (
          <p>
            {t(
              "Portable mode: settings are kept next to the program. Keep the vault next to it too, so the whole folder can be moved to a USB drive or another computer.",
            )}
          </p>
        ) : (
          <p>
            {t(
              "Choose a folder for the vault — an HDD is a good place. Backups are copied there and the originals stay where they are. If the folder isn't empty, the vault is created in a “Versiary” subfolder.",
            )}
          </p>
        )}
        {status.vaultPath && (
          <div className="banner tone-warning" style={{ textAlign: "left" }}>
            {t("Couldn't open the previous vault: {path}. The drive may be disconnected.", { path: status.vaultPath })}
          </div>
        )}
        <div className="stack" style={{ alignItems: "center", gap: 8 }}>
          {status.portable && status.portableVaultPath && (
            <Button
              variant="primary"
              size="md"
              icon={busy ? <Spinner /> : <IconDeviceUsb size={16} />}
              onClick={() => openAt(status.portableVaultPath!)}
              disabled={busy}
            >
              {t("Keep the vault next to the program")}
            </Button>
          )}
          <Button
            variant={status.portable ? "default" : "primary"}
            size="md"
            icon={busy && !status.portable ? <Spinner /> : <IconFolderOpen size={16} />}
            onClick={choose}
            disabled={busy}
          >
            {status.portable ? t("Choose another folder") : t("Choose folder")}
          </Button>
        </div>
        {error && (
          <p className="error-text" style={{ marginTop: 12 }}>
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
