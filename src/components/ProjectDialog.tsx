import { useState } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import { api, errText } from "../api";
import type { Category, Project } from "../types";
import { AppIcon, ICON_KEYS } from "../icons";
import { Button, Field, Modal } from "../ui";
import { count } from "../format";
import { categoryName, t } from "../i18n";

export function IconPicker({ value, onChange, allowDefault }: { value: string | null; onChange: (v: string | null) => void; allowDefault?: string }) {
  return (
    <div className="icon-grid">
      {allowDefault && (
        <button type="button" className={value === null ? "on" : ""} onClick={() => onChange(null)} title={t("Same as the category")} aria-label={t("Same as the category")}>
          <AppIcon name={allowDefault} />
        </button>
      )}
      {ICON_KEYS.filter((k) => k !== allowDefault).map((k) => (
        <button type="button" key={k} className={value === k ? "on" : ""} onClick={() => onChange(k)} aria-label={k}>
          <AppIcon name={k} />
        </button>
      ))}
    </div>
  );
}

/** Create and edit a project. */
export function ProjectDialog({
  project,
  categories,
  defaultCategoryId,
  secureUnlocked,
  onClose,
  onSaved,
  onDeleted,
}: {
  project?: Project;
  categories: Category[];
  defaultCategoryId?: number | null;
  secureUnlocked: boolean;
  onClose: () => void;
  onSaved: (id: number) => void;
  onDeleted?: () => void;
}) {
  // A project can't be moved between the regular and secure sections.
  const allowed = categories.filter((c) => (project ? c.secure === project.secure : !c.secure || secureUnlocked));
  const initialCat =
    project?.categoryId ??
    (allowed.some((c) => c.id === defaultCategoryId) ? defaultCategoryId! : allowed.find((c) => !c.secure)?.id ?? allowed[0]?.id);
  const [name, setName] = useState(project?.name ?? "");
  const [categoryId, setCategoryId] = useState<number>(initialCat);
  const [icon, setIcon] = useState<string | null>(project?.icon ?? null);
  const [description, setDescription] = useState(project?.description ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cat = categories.find((c) => c.id === categoryId);

  const save = async () => {
    if (!name.trim()) return setError(t("Enter a project name"));
    setBusy(true);
    setError(null);
    try {
      if (project) {
        await api.updateProject(project.id, name, icon, description, categoryId);
        onSaved(project.id);
      } else {
        const id = await api.createProject(categoryId, name, icon);
        if (description.trim()) await api.updateProject(id, name, icon, description, categoryId);
        onSaved(id);
      }
    } catch (e) {
      setError(errText(e));
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!project) return;
    const ok = await ask(
      t(
        "Delete the project “{name}” and {versions} from the vault?\n\nThe copies in the vault are deleted permanently. The originals on disk are not affected.",
        { name: project.name, versions: count(project.versionCount, "version") },
      ),
      { title: t("Delete project"), kind: "warning", okLabel: t("Delete"), cancelLabel: t("Cancel") },
    );
    if (!ok) return;
    try {
      await api.deleteProject(project.id);
      onDeleted?.();
    } catch (e) {
      setError(errText(e));
    }
  };

  return (
    <Modal
      title={project ? t("Project") : t("New project")}
      onClose={onClose}
      footer={
        <>
          {project && (
            <Button size="md" variant="danger" onClick={remove} style={{ marginRight: "auto" }}>
              {t("Delete project")}
            </Button>
          )}
          {error && <span className="error-text">{error}</span>}
          <Button size="md" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button size="md" variant="primary" onClick={save} disabled={busy}>
            {project ? t("Save") : t("Create")}
          </Button>
        </>
      }
    >
      <div className="stack">
        <div className="grid2">
          <Field label={t("Name")}>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="mylinks" onKeyDown={(e) => e.key === "Enter" && save()} />
          </Field>
          <Field label={t("Category")}>
            <select value={categoryId} onChange={(e) => setCategoryId(Number(e.target.value))}>
              {allowed.map((c) => (
                <option key={c.id} value={c.id}>
                  {categoryName(c)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label={t("Icon")}>
          <IconPicker value={icon} onChange={setIcon} allowDefault={cat?.secure ? "lock" : cat?.icon ?? "folder"} />
        </Field>
        <Field label={t("Description")}>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} placeholder={t("What this project is")} />
        </Field>
      </div>
    </Modal>
  );
}

export function CategoryDialog({
  category,
  onClose,
  onSaved,
  onDeleted,
}: {
  category?: Category;
  onClose: () => void;
  onSaved: (id: number) => void;
  onDeleted?: () => void;
}) {
  const [name, setName] = useState(category ? categoryName(category) : "");
  const [icon, setIcon] = useState<string>(category?.icon ?? "folder");
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!name.trim()) return setError(t("Enter a name"));
    try {
      if (category) {
        // An unchanged name of a built-in category is stored empty, so it stays translatable.
        const unchangedBuiltin = !!category.builtin && !category.name && name.trim() === categoryName(category);
        await api.updateCategory(category.id, unchangedBuiltin ? "" : name, icon);
        onSaved(category.id);
      } else {
        onSaved(await api.createCategory(name, icon));
      }
    } catch (e) {
      setError(errText(e));
    }
  };

  const remove = async () => {
    if (!category) return;
    try {
      await api.deleteCategory(category.id);
      onDeleted?.();
    } catch (e) {
      setError(errText(e));
    }
  };

  return (
    <Modal
      title={category ? t("Category") : t("New category")}
      onClose={onClose}
      footer={
        <>
          {category && !category.secure && (
            <Button size="md" variant="danger" onClick={remove} style={{ marginRight: "auto" }}>
              {t("Delete")}
            </Button>
          )}
          {error && <span className="error-text">{error}</span>}
          <Button size="md" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button size="md" variant="primary" onClick={save}>
            {category ? t("Save") : t("Create")}
          </Button>
        </>
      }
    >
      <div className="stack">
        <Field label={t("Name")}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("Documents")} onKeyDown={(e) => e.key === "Enter" && save()} />
        </Field>
        <Field label={t("Icon")}>
          <IconPicker value={icon} onChange={(v) => setIcon(v ?? "folder")} />
        </Field>
      </div>
    </Modal>
  );
}
