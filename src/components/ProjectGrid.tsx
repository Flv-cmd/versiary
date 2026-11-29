import { open } from "@tauri-apps/plugin-dialog";
import { IconFolderPlus, IconLock, IconPencil, IconPlus, IconUpload } from "@tabler/icons-react";
import type { Category, Overview, Project } from "../types";
import { AppIcon, toneForIcon } from "../icons";
import { count, formatDate, formatSize } from "../format";
import { categoryName, t } from "../i18n";
import { Button } from "../ui";

export function ProjectCard({ project, category, onOpen }: { project: Project; category?: Category; onOpen: () => void }) {
  const icon = project.icon ?? category?.icon ?? "folder";
  return (
    <button className="pcard" onClick={onOpen}>
      <div className={`tile sm tone-${toneForIcon(icon, project.secure)}`}>
        <AppIcon name={icon} size={17} />
      </div>
      <div className="pcard-body">
        <div className="pcard-name">{project.name}</div>
        <div className="pcard-meta">
          {count(project.versionCount, "version")} · {formatSize(project.totalSize)}
        </div>
        <div className="pcard-date">{project.lastDate ? t("latest {date}", { date: formatDate(project.lastDate) }) : t("no versions yet")}</div>
      </div>
    </button>
  );
}

/** Project grid: "All" or a single category. */
export function ProjectGrid({
  overview,
  category,
  projects,
  dragging,
  onOpenProject,
  onImportPaths,
  onImportFolder,
  onNewProject,
  onEditCategory,
  onLock,
}: {
  overview: Overview;
  category: Category | null;
  projects: Project[];
  dragging: boolean;
  onOpenProject: (id: number) => void;
  onImportPaths: (paths: string[]) => void;
  onImportFolder: () => void;
  onNewProject: () => void;
  onEditCategory: (c: Category) => void;
  onLock: () => void;
}) {
  const pickFiles = async () => {
    const res = await open({ multiple: true, title: t("Files for the vault") });
    if (Array.isArray(res) && res.length) onImportPaths(res);
    else if (typeof res === "string") onImportPaths([res]);
  };

  const list = category ? projects.filter((p) => p.categoryId === category.id) : projects;
  const total = list.reduce((s, p) => s + p.totalSize, 0);
  const catById = new Map(overview.categories.map((c) => [c.id, c]));

  const header = category ? (
    <div className="ph">
      <div className={`tile tone-${toneForIcon(category.icon, category.secure)}`}>
        <AppIcon name={category.secure ? "lock" : category.icon} size={18} />
      </div>
      <div>
        <div className="ph-title">{categoryName(category)}</div>
        <div className="ph-sub">
          {count(list.length, "project")} · {formatSize(total)}
          {category.secure && ` · ${t("encrypted")}`}
        </div>
      </div>
      <div className="ph-actions">
        {category.secure && (
          <Button icon={<IconLock size={14} />} onClick={onLock}>
            {t("Lock")}
          </Button>
        )}
        <Button icon={<IconPlus size={14} />} onClick={onNewProject}>
          {t("New project")}
        </Button>
        {!category.secure && (
          <Button
            iconOnly
            icon={<IconPencil size={14} />}
            onClick={() => onEditCategory(category)}
            aria-label={t("Edit category")}
            title={t("Edit category")}
          />
        )}
      </div>
    </div>
  ) : (
    <div className="ph">
      <div className="tile tone-neutral">
        <AppIcon name="box" size={18} />
      </div>
      <div>
        <div className="ph-title">{t("All projects")}</div>
        <div className="ph-sub">
          {count(list.length, "project")} · {count(list.reduce((s, p) => s + p.versionCount, 0), "version")} · {formatSize(total)}
        </div>
      </div>
      <div className="ph-actions">
        <Button icon={<IconFolderPlus size={14} />} onClick={onImportFolder}>
          {t("Import folder")}
        </Button>
        <Button icon={<IconPlus size={14} />} onClick={onNewProject}>
          {t("New project")}
        </Button>
      </div>
    </div>
  );

  const dropzone = (
    <div className={`dropzone ${dragging ? "active" : ""}`} onClick={pickFiles} role="button" tabIndex={0}>
      {t("Drop files or folders here — each one becomes a version of a project")}
    </div>
  );

  if (!list.length) {
    return (
      <div className="page">
        {header}
        {dropzone}
        <div className="empty">
          <div className={`empty-icon tone-${category ? toneForIcon(category.icon, category.secure) : "accent"}`}>
            <IconUpload size={22} aria-hidden />
          </div>
          <h3>{category ? t("Add the first project to “{name}”", { name: categoryName(category) }) : t("Put your backups here")}</h3>
          <p>
            {t(
              "Drag archives and folders into the window or import a whole folder: names, dates and notes are picked up from the file names automatically.",
            )}
          </p>
          <div className="row">
            <Button size="md" icon={<IconFolderPlus size={16} />} onClick={onImportFolder}>
              {t("Import folder")}
            </Button>
            <Button size="md" icon={<IconUpload size={16} />} onClick={pickFiles}>
              {t("Choose files")}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (category) {
    return (
      <div className="page">
        {header}
        {dropzone}
        <div className="pgrid">
          {list.map((p) => (
            <ProjectCard key={p.id} project={p} category={category} onOpen={() => onOpenProject(p.id)} />
          ))}
        </div>
      </div>
    );
  }

  // "All": sections by category.
  return (
    <div className="page">
      {header}
      {dropzone}
      {overview.categories.map((c) => {
        const ps = list.filter((p) => p.categoryId === c.id);
        if (!ps.length) return null;
        return (
          <section key={c.id}>
            <div className="section-title">
              <AppIcon name={c.secure ? "lock" : c.icon} size={14} />
              {categoryName(c)}
              <span className="count">{ps.length}</span>
            </div>
            <div className="pgrid">
              {ps.map((p) => (
                <ProjectCard key={p.id} project={p} category={catById.get(p.categoryId)} onOpen={() => onOpenProject(p.id)} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
