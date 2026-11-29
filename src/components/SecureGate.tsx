import { useState, type FormEvent } from "react";
import { IconAlertTriangle, IconLock, IconShieldLock } from "@tabler/icons-react";
import { api, errText } from "../api";
import { Button, Field, PasswordInput, Spinner } from "../ui";

/** Экран входа в секретный раздел: создание мастер-пароля или разблокировка. */
export function SecureGate({ configured, onUnlocked }: { configured: boolean; onUnlocked: () => void }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!configured) {
      if (pw.length < 8) return setError("Пароль должен быть не короче 8 символов");
      if (pw !== pw2) return setError("Пароли не совпадают");
    } else if (!pw) {
      return setError("Введи мастер-пароль");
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
        <h2>{configured ? "Секретный раздел заблокирован" : "Создай мастер-пароль"}</h2>
        <p>
          {configured
            ? "Файлы, заметки и пароли от архивов здесь зашифрованы. Введи мастер-пароль, чтобы открыть их."
            : "Файлы в этом разделе шифруются (XChaCha20-Poly1305, ключ из пароля через Argon2id). Пароли от архивов тоже хранятся под ним."}
        </p>
        <form onSubmit={submit}>
          <Field label="Мастер-пароль">
            <PasswordInput value={pw} onChange={setPw} autoFocus autoComplete={configured ? "current-password" : "new-password"} />
          </Field>
          {!configured && (
            <>
              <Field label="Ещё раз">
                <PasswordInput value={pw2} onChange={setPw2} autoComplete="new-password" />
              </Field>
              <div className="banner tone-warning">
                <IconAlertTriangle size={16} style={{ flex: "none", marginTop: 1 }} aria-hidden />
                <span>Если забудешь пароль, восстановить зашифрованные файлы не получится. Запиши его в надёжное место.</span>
              </div>
            </>
          )}
          {error && <span className="error-text">{error}</span>}
          <Button type="submit" variant="primary" size="md" disabled={busy} icon={busy ? <Spinner /> : undefined}>
            {configured ? "Открыть" : "Создать и открыть"}
          </Button>
        </form>
      </div>
    </div>
  );
}
