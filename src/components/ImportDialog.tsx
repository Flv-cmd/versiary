import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { IconFile, IconFileZip, IconFolder, IconLock, IconX } from "@tabler/icons-react";
import { api, errText } from "../api";
import type { ImportItem, ImportReport, Overview, PathInfo, Project } from "../types";
import { categoryForHint, parseName } from "../parse";
import { count, formatSize, isoFromDate, todayIso } from "../format";
import { getLang, t } from "../i18n";
import { Button, Modal, PasswordInput, ProgressBar, Spinner, useProgress } from "../ui";

export type ImportSource = { paths: string[] } | { dir: string };

// One line per file: only the project is shown. Date, label, note, tags and the "working" mark come from the
// file name and are saved as they are; they can be changed later in the version card.
interface Row {
  info: PathInfo;
  project: string;
  categoryId: number;
  date: string;
  label: string;
  note: string;
  tags: string[];
  starred: boolean;
}

const isArchive = (f: string) => f === "zip" || f === "7z" || f === "rar";
const norm = (s: string) => s.trim().toLowerCase();

export function ImportDialog({
  source,
  overview,
  projects,
  defaultProjectId,
  defaultCategoryId,
  onClose,
  onDone,
  onSecureUnlocked,
}: {
  source: ImportSource;
  overview: Overview;
  projects: Project[];
  defaultProjectId: number | null;
  defaultCategoryId: number | null;
  onClose: () => void;
  onDone: (report: ImportReport) => void;
  onSecureUnlocked: () => void;
}) {
  const categories = overview.categories;
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unlockPw, setUnlockPw] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const known = useRef(new Set<string>());
  const progress = useProgress(["import"]);
  const defaultProject = projects.find((p) => p.id === defaultProjectId) ?? null;

  const makeRow = (info: PathInfo): Row => {
    const parsed = parseName(info.name, info.isDir, getLang());
    const hinted = categoryForHint(parsed.hint, categories) ?? categories.find((c) => !c.secure) ?? categories[0];
    const defaultCat = categories.find((c) => c.id === defaultCategoryId);
    const match = projects.find((p) => norm(p.name) === norm(parsed.project));
    return {
      info,
      project: defaultProject?.name ?? match?.name ?? parsed.project,
      categoryId: (defaultCat ?? hinted).id,
      date: parsed.date ?? (info.modified ? isoFromDate(new Date(info.modified)) : todayIso()),
      label: parsed.label,
      note: parsed.note,
      tags: parsed.tags,
      starred: parsed.starred,
    };
  };

  // Load path info; a new drag-and-drop appends rows.
  const sourceKey = "dir" in source ? `dir:${source.dir}` : source.paths.join("\n");
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const infos =
          "dir" in source ? await api.inspectDir(source.dir) : await api.inspectPaths(source.paths.filter((p) => !known.current.has(p)));
        if (cancelled) return;
        const fresh = infos.filter((i) => !known.current.has(i.path));
        fresh.forEach((i) => known.current.add(i.path));
        setRows((rs) => [...rs, ...fresh.map(makeRow)]);
      } catch (e) {
        setError(errText(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // makeRow depends on lists that don't change while the dialog is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceKey]);

  const setProject = (i: number, project: string) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, project } : r)));
  const remove = (i: number) =>
    setRows((rs) => {
      known.current.delete(rs[i].info.path);
      return rs.filter((_, j) => j !== i);
    });

  // The typed name picks an existing project (the open one first); any other name creates a new project.
  const existingFor = (r: Row): Project | null => {
    if (defaultProject && norm(defaultProject.name) === norm(r.project)) return defaultProject;
    return projects.find((p) => norm(p.name) === norm(r.project)) ?? null;
  };
  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const isSecureTarget = (r: Row) => {
    const p = existingFor(r);
    return p ? !!p.secure : !!catById.get(r.categoryId)?.secure;
  };
  const needsUnlock = !overview.secureUnlocked && rows.some(isSecureTarget);
  const projectNames = useMemo(() => [...new Set(projects.map((p) => p.name).filter(Boolean))].sort(), [projects]);
  const allFiles = rows.every((r) => !r.info.isDir);

  const unlock = async (e: FormEvent) => {
    e.preventDefault();
    setUnlocking(true);
    setError(null);
    try {
      if (overview.secureConfigured) await api.secureUnlock(unlockPw);
      else {
        if (unlockPw.length < 8) throw t("The master password must be at least 8 characters long");
        await api.secureSetup(unlockPw);
      }
      setUnlockPw("");
      onSecureUnlocked();
    } catch (err) {
      setError(errText(err));
    } finally {
      setUnlocking(false);
    }
  };

  const submit = async () => {
    setError(null);
    if (!rows.length) return;
    const empty = rows.find((r) => !r.project.trim());
    if (empty) return setError(t("{name}: enter a project name", { name: empty.info.name }));
    if (needsUnlock) return setError(t("Unlock the secure section first"));
    const items: ImportItem[] = rows.map((r) => {
      const existing = existingFor(r);
      return {
        path: r.info.path,
        projectId: existing ? existing.id : null,
        newProjectName: existing ? null : r.project.trim(),
        newProjectCategoryId: existing ? null : r.categoryId,
        label: r.label,
        versionDate: r.date,
        note: r.note,
        tags: r.tags,
        starred: r.starred,
        password: null,
      };
    });
    setBusy(true);
    try {
      onDone(await api.importItems(items));
    } catch (e) {
      setError(errText(e));
      setBusy(false);
    }
  };

  const ratio = progress && progress.total > 0 ? progress.done / progress.total : 0;
  const title = rows.length ? t("Add {n}", { n: count(rows.length, allFiles ? "file" : "item") }) : t("Add to the vault");

  return (
    <Modal
      title={title}
      size="mid"
      onClose={() => !busy && onClose()}
      closeOnBackdrop={false}
      footer={
        <>
          <div className="left">
            {busy && progress ? (
              <>
                <div className="progress-label">
                  <span>{progress.label}</span>
                  <span>
                    {t("{i} of {n}", { i: Math.min(progress.index + 1, progress.count), n: progress.count })} · {Math.round(ratio * 100)}%
                  </span>
                </div>
                <ProgressBar value={ratio} />
              </>
            ) : (
              error && <span className="error-text">{error}</span>
            )}
          </div>
          <Button size="md" onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button size="md" variant="primary" onClick={submit} disabled={busy || loading || !rows.length} icon={busy ? <Spinner /> : undefined}>
            {t("Add")}
          </Button>
        </>
      }
    >
      {loading && !rows.length ? (
        <div className="empty">
          <Spinner />
        </div>
      ) : (
        <div>
          {needsUnlock && (
            <form className="banner tone-danger" style={{ alignItems: "center", marginBottom: 12 }} onSubmit={unlock}>
              <IconLock size={16} style={{ flex: "none" }} aria-hidden />
              <span style={{ flex: 1 }}>
                {overview.secureConfigured
                  ? t("Some files go to Secure — unlock the section:")
                  : t("Secure files need a master password — create one (8+ characters):")}
              </span>
              <div style={{ width: 200 }}>
                <PasswordInput value={unlockPw} onChange={setUnlockPw} placeholder={t("Master password")} />
              </div>
              <Button type="submit" size="md" disabled={unlocking || !unlockPw} icon={unlocking ? <Spinner /> : undefined}>
                {overview.secureConfigured ? t("Unlock") : t("Create")}
              </Button>
            </form>
          )}

          <datalist id="import-projects">
            {projectNames.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>

          <div className="ilist">
            {rows.map((r, i) => {
              const icon = r.info.isDir ? <IconFolder size={16} /> : isArchive(r.info.format) ? <IconFileZip size={16} /> : <IconFile size={16} />;
              const isNew = !existingFor(r) && r.project.trim() !== "";
              return (
                <div key={r.info.path} className="iline">
                  <span className="iline-icon">{icon}</span>
                  <span className="iline-name" title={`${r.info.path} · ${formatSize(r.info.size)}`}>
                    {r.info.name}
                  </span>
                  <span className="iline-project">
                    <input
                      value={r.project}
                      onChange={(e) => setProject(i, e.target.value)}
                      list="import-projects"
                      placeholder={t("Project name")}
                      aria-label={t("Project")}
                    />
                    {isSecureTarget(r) && <IconLock size={13} className="iline-lock" aria-label={t("Secure")} />}
                    {isNew && <span className="iline-tag">{t("new")}</span>}
                  </span>
                  <Button variant="ghost" iconOnly icon={<IconX size={14} />} onClick={() => remove(i)} disabled={busy} aria-label={t("Remove")} />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Modal>
  );
}
