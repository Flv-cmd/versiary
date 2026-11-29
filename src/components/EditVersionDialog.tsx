import { useState } from "react";
import { api, errText } from "../api";
import type { Project, Version } from "../types";
import { splitTags } from "../parse";
import { t } from "../i18n";
import { Badge, Button, Field, Modal, tagTone } from "../ui";

export function EditVersionDialog({
  version,
  projects,
  onClose,
  onSaved,
}: {
  version: Version;
  projects: Project[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(version.versionDate);
  const [label, setLabel] = useState(version.label);
  const [note, setNote] = useState(version.note);
  const [tags, setTags] = useState(version.tags.join(", "));
  const [starred, setStarred] = useState(version.starred);
  const [projectId, setProjectId] = useState(version.projectId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError(t("Enter a date"));
    setBusy(true);
    setError(null);
    try {
      await api.updateVersion(version.id, label, date, note, splitTags(tags), starred);
      if (projectId !== version.projectId) await api.moveVersion(version.id, projectId);
      onSaved();
    } catch (e) {
      setError(errText(e));
      setBusy(false);
    }
  };

  const tagList = splitTags(tags);

  return (
    <Modal
      title={t("Edit version")}
      onClose={onClose}
      footer={
        <>
          {error && <span className="error-text left">{error}</span>}
          <Button size="md" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button size="md" variant="primary" onClick={save} disabled={busy}>
            {t("Save")}
          </Button>
        </>
      }
    >
      <div className="stack">
        <div className="hint">{version.originalName}</div>
        <div className="grid2">
          <Field label={t("Version date")}>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label={t("Label")} hint={t("For example: v1.2.0, final")}>
            <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="v1.0" />
          </Field>
        </div>
        <Field label={t("Note")}>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder={t("What's in this version and why it was saved")} />
        </Field>
        <Field
          label={t("Tags, comma-separated")}
          hint={
            tagList.length ? (
              <span style={{ display: "inline-flex", gap: 4, flexWrap: "wrap", marginTop: 2 }}>
                {tagList.map((tag) => (
                  <Badge key={tag} tone={tagTone(tag)}>
                    {tag}
                  </Badge>
                ))}
              </span>
            ) : undefined
          }
        >
          <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder={t("Claude, before Claude, final")} />
        </Field>
        <label className="check">
          <input type="checkbox" checked={starred} onChange={(e) => setStarred(e.target.checked)} />
          {t("Working version (starred)")}
        </label>
        <Field label={t("Project")}>
          <select value={projectId} onChange={(e) => setProjectId(Number(e.target.value))}>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
    </Modal>
  );
}
