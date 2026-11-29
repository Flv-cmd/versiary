import { useEffect, useState } from "react";
import { IconCopy, IconLock } from "@tabler/icons-react";
import { api, errText } from "../api";
import type { Overview, Version } from "../types";
import { Button, Field, Modal, PasswordInput, Spinner, useToast } from "../ui";

/** Пароль от архива. Хранится зашифрованным ключом секретного раздела. */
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
      toast(value ? "Пароль сохранён" : "Пароль удалён");
      onSaved();
    } catch (e) {
      setError(errText(e));
    }
  };

  if (!unlocked) {
    return (
      <Modal title="Пароль от архива" onClose={onClose}>
        <div className="gate" style={{ margin: "8px auto 4px" }}>
          <div className="tile tone-danger">
            <IconLock size={24} aria-hidden />
          </div>
          <p>
            Пароли от архивов хранятся зашифрованными мастер-паролем.{" "}
            {overview.secureConfigured ? "Открой раздел «Секретное», чтобы посмотреть или сохранить пароль." : "Сначала создай мастер-пароль в разделе «Секретное»."}
          </p>
          <Button variant="primary" size="md" onClick={onGoSecure}>
            Перейти в «Секретное»
          </Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title="Пароль от архива"
      onClose={onClose}
      footer={
        <>
          {version.hasPassword && (
            <Button size="md" variant="danger" className="left" style={{ marginRight: "auto" }} onClick={() => save(null)}>
              Удалить пароль
            </Button>
          )}
          <Button size="md" onClick={onClose}>
            Отмена
          </Button>
          <Button size="md" variant="primary" onClick={() => save(pw.trim() || null)}>
            Сохранить
          </Button>
        </>
      }
    >
      <div className="stack">
        <div className="hint">{version.originalName}</div>
        {loading ? (
          <Spinner />
        ) : (
          <Field label="Пароль" error={error}>
            <div className="row" style={{ alignItems: "center" }}>
              <div style={{ flex: 1 }}>
                <PasswordInput value={pw} onChange={setPw} autoFocus placeholder="Пароль от архива" />
              </div>
              <Button
                size="md"
                iconOnly
                icon={<IconCopy size={15} />}
                aria-label="Скопировать"
                title="Скопировать"
                disabled={!pw}
                onClick={async () => {
                  await navigator.clipboard.writeText(pw);
                  toast("Пароль скопирован", "info");
                }}
              />
            </div>
          </Field>
        )}
      </div>
    </Modal>
  );
}
