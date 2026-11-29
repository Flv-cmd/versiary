import { useEffect, useState } from "react";
import { IconCopy, IconLock } from "@tabler/icons-react";
import { api, errText } from "../api";
import type { Overview, Version } from "../types";
import { t } from "../i18n";
import { Button, Field, Modal, PasswordInput, Spinner, useToast } from "../ui";

/** Archive password. Stored encrypted with the secure section's key. */
export function PasswordDialog({
  version,
  overview,
  onClose,
  onSaved,
  onGoSecure,
}: {
  version: Version;
  overview: Overview;
  onClose: () => void;
  onSaved: () => void;
  onGoSecure: () => void;
}) {
  const toast = useToast();
  const unlocked = overview.secureUnlocked;
  const [pw, setPw] = useState("");
  const [loading, setLoading] = useState(unlocked && version.hasPassword);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!unlocked || !version.hasPassword) return;
    api
      .getPassword(version.id)
      .then((p) => setPw(p ?? ""))
      .catch((e) => setError(errText(e)))
      .finally(() => setLoading(false));
  }, [unlocked, version.id, version.hasPassword]);

  const save = async (value: string | null) => {
    try {
      await api.setPassword(version.id, value);
      toast(value ? t("Password saved") : t("Password removed"));
      onSaved();
    } catch (e) {
      setError(errText(e));
    }
  };

  if (!unlocked) {
    return (
      <Modal title={t("Archive password")} onClose={onClose}>
        <div className="gate" style={{ margin: "8px auto 4px" }}>
          <div className="tile tone-danger">
            <IconLock size={24} aria-hidden />
          </div>
          <p>
            {t("Archive passwords are stored encrypted with the master password.")}{" "}
            {overview.secureConfigured
              ? t("Unlock the Secure section to view or save the password.")
              : t("First create a master password in the Secure section.")}
          </p>
          <Button variant="primary" size="md" onClick={onGoSecure}>
            {t("Go to Secure")}
          </Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title={t("Archive password")}
      onClose={onClose}
      footer={
        <>
          {version.hasPassword && (
            <Button size="md" variant="danger" style={{ marginRight: "auto" }} onClick={() => save(null)}>
              {t("Remove password")}
            </Button>
          )}
          <Button size="md" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button size="md" variant="primary" onClick={() => save(pw.trim() || null)}>
            {t("Save")}
          </Button>
        </>
      }
    >
      <div className="stack">
        <div className="hint">{version.originalName}</div>
        {loading ? (
          <Spinner />
        ) : (
          <Field label={t("Password")} error={error}>
            <div className="row" style={{ alignItems: "center" }}>
              <div style={{ flex: 1 }}>
                <PasswordInput value={pw} onChange={setPw} autoFocus placeholder={t("Archive password")} />
              </div>
              <Button
                size="md"
                iconOnly
                icon={<IconCopy size={15} />}
                aria-label={t("Copy")}
                title={t("Copy")}
                disabled={!pw}
                onClick={async () => {
                  await navigator.clipboard.writeText(pw);
                  toast(t("Password copied"), "info");
                }}
              />
            </div>
          </Field>
        )}
      </div>
    </Modal>
  );
}
