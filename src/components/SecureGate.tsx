import { useState, type FormEvent } from "react";
import { IconAlertTriangle, IconLock, IconShieldLock } from "@tabler/icons-react";
import { api, errText } from "../api";
import { t } from "../i18n";
import { Button, Field, PasswordInput, Spinner } from "../ui";

/** Entry screen of the secure section: create a master password or unlock. */
export function SecureGate({ configured, onUnlocked }: { configured: boolean; onUnlocked: () => void }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!configured) {
      if (pw.length < 8) return setError(t("The password must be at least 8 characters long"));
      if (pw !== pw2) return setError(t("The passwords don't match"));
    } else if (!pw) {
      return setError(t("Enter the master password"));
    }
    setBusy(true);
    try {
      if (configured) await api.secureUnlock(pw);
      else await api.secureSetup(pw);
      setPw("");
      setPw2("");
      onUnlocked();
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="center-screen">
      <div className="gate">
        <div className="tile tone-danger">{configured ? <IconLock size={26} aria-hidden /> : <IconShieldLock size={26} aria-hidden />}</div>
        <h2>{configured ? t("The secure section is locked") : t("Create a master password")}</h2>
        <p>
          {configured
            ? t("Files, notes and archive passwords here are encrypted. Enter the master password to open them.")
            : t("Files in this section are encrypted (XChaCha20-Poly1305, key derived from the password with Argon2id). Archive passwords are stored under it too.")}
        </p>
        <form onSubmit={submit}>
          <Field label={t("Master password")}>
            <PasswordInput value={pw} onChange={setPw} autoFocus autoComplete={configured ? "current-password" : "new-password"} />
          </Field>
          {!configured && (
            <>
              <Field label={t("Repeat")}>
                <PasswordInput value={pw2} onChange={setPw2} autoComplete="new-password" />
              </Field>
              <div className="banner tone-warning">
                <IconAlertTriangle size={16} style={{ flex: "none", marginTop: 1 }} aria-hidden />
                <span>{t("If you forget the password, the encrypted files can't be recovered. Write it down somewhere safe.")}</span>
              </div>
            </>
          )}
          {error && <span className="error-text">{error}</span>}
          <Button type="submit" variant="primary" size="md" disabled={busy} icon={busy ? <Spinner /> : undefined}>
            {configured ? t("Unlock") : t("Create and unlock")}
          </Button>
        </form>
      </div>
    </div>
  );
}
