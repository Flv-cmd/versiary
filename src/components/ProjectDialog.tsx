import { useState } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import { api, errText } from "../api";
import type { Category, Project } from "../types";
import { AppIcon, ICON_KEYS } from "../icons";
import { Button, Field, Modal } from "../ui";
import { count, VERSION_FORMS } from "../format";

export function IconPicker({ value, onChange, allowDefault }: { value: string | null; onChange: (v: string | null) => void; allowDefault?: string }) {
  return (
    <div className="icon-grid">
      {allowDefault && (
        <button type="button" className={value === null ? "on" : ""} onClick={() => onChange(null)} title="Как у категории" aria-label="Как у категории">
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

/** Создание и редактирование проекта. */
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
  // Проект нельзя перенести между обычным и секретным разделом.
  const allowed = categories.filter((c) => (project ? c.secure === project.secure : !c.secure || secureUnlocked));
  const initialCat =
    project?.categoryId ?? (allowed.some((c) => c.id === defaultCategoryId) ? defaultCategoryId! : allowed.find((c) => !c.secure)?.id ?? allowed[0]?.id);
  const [name, setName] = useState(project?.name ?? "");
  const [categoryId, setCategoryId] = useState<number>(initialCat);
  const [icon, setIcon] = useState<string | null>(project?.icon ?? null);
  const [description, setDescription] = useState(project?.description ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cat = categories.find((c) => c.id === categoryId);

  const save = async () => {
    if (!name.trim()) return setError("Укажи название проекта");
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
      `Удалить проект «${project.name}» и ${count(project.versionCount, VERSION_FORMS)} из хранилища?\n\nКопии в хранилище будут удалены безвозвратно. Оригиналы на диске не затрагиваются.`,
      { title: "Удаление проекта", kind: "warning", okLabel: "Удалить", cancelLabel: "Отмена" },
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
      title={project ? "Проект" : "Новый проект"}
      onClose={onClose}
      footer={
        <>
          {project && (
            <Button size="md" variant="danger" onClick={remove} style={{ marginRight: "auto" }}>
              Удалить проект
            </Button>
          )}
          {error && <span className="error-text">{error}</span>}
          <Button size="md" onClick={onClose}>
            Отмена
          </Button>
          <Button size="md" variant="primary" onClick={save} disabled={busy}>
            {project ? "Сохранить" : "Создать"}
          </Button>
        </>
      }
    >
      <div className="stack">
        <div className="grid2">
          <Field label="Название">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="mylinks" onKeyDown={(e) => e.key === "Enter" && save()} />
          </Field>
          <Field label="Категория">
            <select value={categoryId} onChange={(e) => setCategoryId(Number(e.target.value))}>
              {allowed.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Иконка">
          <IconPicker value={icon} onChange={setIcon} allowDefault={cat?.secure ? "lock" : cat?.icon ?? "folder"} />
        </Field>
        <Field label="Описание">
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} placeholder="Что это за проект" />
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
  const [name, setName] = useState(category?.name ?? "");
  const [icon, setIcon] = useState<string>(category?.icon ?? "folder");
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!name.trim()) return setError("Укажи название");
    try {
      if (category) {
        await api.updateCategory(category.id, name, icon);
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
      title={category ? "Категория" : "Новая категория"}
      onClose={onClose}
      footer={
        <>
          {category && !category.secure && (
            <Button size="md" variant="danger" onClick={remove} style={{ marginRight: "auto" }}>
              Удалить
            </Button>
          )}
          {error && <span className="error-text">{error}</span>}
          <Button size="md" onClick={onClose}>
            Отмена
          </Button>
          <Button size="md" variant="primary" onClick={save}>
            {category ? "Сохранить" : "Создать"}
          </Button>
        </>
      }
    >
      <div className="stack">
        <Field label="Название">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Документы" onKeyDown={(e) => e.key === "Enter" && save()} />
        </Field>
        <Field label="Иконка">
          <IconPicker value={icon} onChange={(v) => setIcon(v ?? "folder")} />
        </Field>
      </div>
    </Modal>
  );
}
