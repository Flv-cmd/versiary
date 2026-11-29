import { useCallback, useEffect, useRef, useState } from "react";
import { ask, open } from "@tauri-apps/plugin-dialog";
import { IconChevronLeft, IconFile, IconFolder, IconPencil, IconPlus } from "@tabler/icons-react";
import { api, errText } from "../api";
import type { Category, Overview, Project, Version } from "../types";
import { AppIcon, toneForIcon } from "../icons";
import { count, formatDate, formatSize } from "../format";
import { categoryName, t } from "../i18n";
import { Button, Spinner, useToast } from "../ui";
import { VersionCard, type VersionAction } from "./VersionCard";
import { ContentsDialog } from "./ContentsDialog";
import { CompareDialog } from "./CompareDialog";
import { EditVersionDialog } from "./EditVersionDialog";
import { PasswordDialog } from "./PasswordDialog";

/** Extensions that Windows runs as programs or scripts. */
const RISKY_EXT = new Set([
  "exe", "msi", "msix", "appx", "bat", "cmd", "com", "scr", "pif", "cpl", "msc", "ps1", "psm1",
  "vbs", "vbe", "js", "jse", "wsf", "wsh", "hta", "lnk", "url", "reg", "jar", "inf", "application", "sh", "py",
]);

export function ProjectView({
  project,
  category,
  overview,
  projects,
  rev,
  dragging,
  focusVersion,
  onBack,
  onEditProject,
  onImportPaths,
  onChanged,
  onGoSecure,
}: {
  project: Project;
  category?: Category;
  overview: Overview;
  projects: Project[];
  rev: number;
  dragging: boolean;
  focusVersion?: number;
  onBack: () => void;
  onEditProject: () => void;
  onImportPaths: (paths: string[]) => void;
  onChanged: () => void;
  onGoSecure: () => void;
}) {
  const toast = useToast();
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [menu, setMenu] = useState(false);
  const [dialog, setDialog] = useState<{ kind: VersionAction; v: Version } | null>(null);
  const [flashId, setFlashId] = useState<number | null>(focusVersion ?? null);
  const cardRefs = useRef(new Map<number, HTMLDivElement>());
  const firstLoad = useRef(true);

  const load = useCallback(async () => {
    try {
      const vs = await api.listVersions(project.id);
      setVersions(vs);
      if (firstLoad.current) {
        firstLoad.current = false;
        const initial = focusVersion ?? vs[0]?.id;
        if (initial != null) setExpanded(new Set([initial]));
      }
    } catch (e) {
      toast(errText(e), "error");
      setVersions([]);
    }
  }, [project.id, focusVersion, toast]);

  useEffect(() => {
    load();
  }, [load, rev]);

  useEffect(() => {
    if (focusVersion == null || !versions) return;
    setExpanded((s) => new Set(s).add(focusVersion));
    setFlashId(focusVersion);
    requestAnimationFrame(() => cardRefs.current.get(focusVersion)?.scrollIntoView({ block: "center", behavior: "smooth" }));
    const timer = setTimeout(() => setFlashId(null), 1700);
    return () => clearTimeout(timer);
  }, [focusVersion, versions === null]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [menu]);

  const addVersion = async (directory: boolean) => {
    setMenu(false);
    const res = (await open({
      directory,
      multiple: !directory,
      title: directory ? t("Folder — a new version") : t("Files — new versions"),
    })) as string | string[] | null;
    if (typeof res === "string") onImportPaths([res]);
    else if (Array.isArray(res) && res.length) onImportPaths(res);
  };

  const action = async (a: VersionAction, v: Version) => {
    try {
      switch (a) {
        case "export": {
          const dir = await open({ directory: true, title: t("Extract to") });
          if (typeof dir !== "string") return;
          const path = await api.exportVersion(v.id, dir);
          toast(t("Extracted: {path}", { path }), "success", { label: t("Show"), onClick: () => api.revealPath(path) });
          return;
        }
        case "open": {
          const ext = v.originalName.split(".").pop()?.toLowerCase() ?? "";
          if (v.kind === "file" && RISKY_EXT.has(ext)) {
            const ok = await ask(
              t("“{name}” is a program or script (.{ext}). Opening it will run it.\n\nOnly run it if you're sure it's your file.", {
                name: v.originalName,
                ext,
              }),
              { title: t("Run program"), kind: "warning", okLabel: t("Run"), cancelLabel: t("Cancel") },
            );
            if (!ok) return;
          }
          await api.openVersion(v.id);
          toast(
            v.secure
              ? t("A temporary decrypted copy was opened. It is deleted when the section locks or the app exits; changes to it don't go back into the vault.")
              : t("A temporary copy was opened: changes to it don't go back into the vault."),
            "info",
          );
          return;
        }
        case "delete": {
          const ok = await ask(
            t(
              "Delete the version from {date} ({name}) from the vault?\n\nThe copy in the vault is deleted permanently. The original on disk, if it still exists, is not affected.",
              { date: formatDate(v.versionDate), name: v.originalName },
            ),
            { title: t("Delete version"), kind: "warning", okLabel: t("Delete"), cancelLabel: t("Cancel") },
          );
          if (!ok) return;
          await api.deleteVersion(v.id);
          toast(t("Version deleted"));
          onChanged();
          return;
        }
        default:
          setDialog({ kind: a, v });
      }
    } catch (e) {
      toast(errText(e), "error");
    }
  };

  const icon = project.icon ?? category?.icon ?? "folder";
  const lastDate = versions?.[0]?.versionDate ?? project.lastDate;

  return (
    <div className="page">
      <div className="crumbs">
        <button onClick={onBack}>
          <IconChevronLeft size={14} aria-hidden />
          {category ? categoryName(category) : t("All projects")}
        </button>
      </div>

      <div className="ph">
        <div className={`tile tone-${toneForIcon(icon, project.secure)}`}>
          <AppIcon name={icon} size={18} />
        </div>
        <div style={{ minWidth: 0 }}>
          <div className="ph-title">{project.name}</div>
          <div className="ph-sub">
            {count(versions?.length ?? project.versionCount, "version")} · {formatSize(project.totalSize)}
            {lastDate && ` · ${t("updated {date}", { date: formatDate(lastDate) })}`}
          </div>
        </div>
        <div className="ph-actions">
          <div style={{ position: "relative" }}>
            <Button
              icon={<IconPlus size={14} />}
              onClick={(e) => {
                e.stopPropagation();
                setMenu((m) => !m);
              }}
            >
              {t("New version")}
            </Button>
            {menu && (
              <div className="modal" style={{ position: "absolute", right: 0, top: 32, width: 190, padding: 4, zIndex: 20 }}>
                <button className="nav-item" onClick={() => addVersion(false)}>
                  <IconFile size={16} aria-hidden /> {t("File or archive…")}
                </button>
                <button className="nav-item" onClick={() => addVersion(true)}>
                  <IconFolder size={16} aria-hidden /> {t("Folder…")}
                </button>
              </div>
            )}
          </div>
          <Button iconOnly icon={<IconPencil size={14} />} onClick={onEditProject} aria-label={t("Edit project")} title={t("Edit project")} />
        </div>
      </div>
      {project.description && <p className="ph-desc">{project.description}</p>}

      <div className={`dropzone ${dragging ? "active" : ""}`} onClick={() => addVersion(false)} role="button" tabIndex={0}>
        {t("Drop a file or folder here")}
      </div>

      {versions === null ? (
        <div className="empty">
          <Spinner />
        </div>
      ) : versions.length === 0 ? (
        <div className="empty">
          <h3>{t("No versions yet")}</h3>
          <p>{t("Drop an archive or folder here — it becomes the first version of the project.")}</p>
        </div>
      ) : (
        versions.map((v, i) => (
          <VersionCard
            key={v.id}
            ref={(el) => {
              if (el) cardRefs.current.set(v.id, el);
              else cardRefs.current.delete(v.id);
            }}
            v={v}
            isLatest={i === 0}
            expanded={expanded.has(v.id)}
            flash={flashId === v.id}
            canCompare={versions.length > 1}
            onToggle={() =>
              setExpanded((s) => {
                const n = new Set(s);
                if (n.has(v.id)) n.delete(v.id);
                else n.add(v.id);
                return n;
              })
            }
            onAction={(a) => action(a, v)}
          />
        ))
      )}

      {dialog?.kind === "contents" && (
        <ContentsDialog version={dialog.v} onClose={() => setDialog(null)} onChanged={load} secureUnlocked={overview.secureUnlocked} />
      )}
      {dialog?.kind === "compare" && versions && <CompareDialog version={dialog.v} versions={versions} onClose={() => setDialog(null)} />}
      {dialog?.kind === "edit" && (
        <EditVersionDialog
          version={dialog.v}
          projects={projects.filter((p) => p.secure === project.secure)}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            onChanged();
          }}
        />
      )}
      {dialog?.kind === "password" && (
        <PasswordDialog
          version={dialog.v}
          overview={overview}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            load();
          }}
          onGoSecure={() => {
            setDialog(null);
            onGoSecure();
          }}
        />
      )}
    </div>
  );
}
