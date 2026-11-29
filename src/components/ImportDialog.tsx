import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { IconFile, IconFileZip, IconFolder, IconKey, IconLock, IconStar } from "@tabler/icons-react";
import { api, errText } from "../api";
import type { ImportItem, ImportReport, Overview, PathInfo, Project } from "../types";
import { categoryForHint, parseName, splitTags } from "../parse";
import { count, formatSize, isoFromDate, todayIso } from "../format";
import { categoryName, getLang, t } from "../i18n";
import { Button, Modal, PasswordInput, ProgressBar, Spinner, useProgress } from "../ui";

export type ImportSource = { paths: string[] } | { dir: string };

interface Row {
  info: PathInfo;
  include: boolean;
  mode: "existing" | "new";
  projectId: number | null;
  newName: string;
  categoryId: number;
  date: string;
  label: string;
  note: string;
  tags: string;
  starred: boolean;
  showPw: boolean;
  password: string;
}

const isArchive = (f: string) => f === "zip" || f === "7z" || f === "rar";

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

  const makeRow = (info: PathInfo): Row => {
    const parsed = parseName(info.name, info.isDir, getLang());
    const date = parsed.date ?? (info.modified ? isoFromDate(new Date(info.modified)) : todayIso());
    const hinted = categoryForHint(parsed.hint, categories) ?? categories.find((c) => !c.secure) ?? categories[0];
    const defaultCat = categories.find((c) => c.id === defaultCategoryId);
    let mode: Row["mode"] = "new";
    let projectId: number | null = null;
    if (defaultProjectId != null) {
      mode = "existing";
      projectId = defaultProjectId;
    } else {
      const match = projects.find((p) => p.name.trim().toLowerCase() === parsed.project.trim().toLowerCase());
      if (match) {
        mode = "existing";
        projectId = match.id;
      }
    }
    return {
      info,
      include: true,
      mode,
      projectId,
      newName: parsed.project,
      categoryId: (defaultCat ?? hinted).id,
      date,
      label: parsed.label,
      note: parsed.note,
      tags: parsed.tags.join(", "),
      starred: parsed.starred,
      showPw: false,
      password: "",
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

  const update = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const included = rows.filter((r) => r.include);
  const totalSize = included.reduce((s, r) => s + r.info.size, 0);
  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const isSecureTarget = (r: Row) =>
    r.mode === "new" ? !!catById.get(r.categoryId)?.secure : !!projects.find((p) => p.id === r.projectId)?.secure;
  const needsUnlock = !overview.secureUnlocked && included.some((r) => isSecureTarget(r) || r.password.trim());

  const grouped = useMemo(
    () => categories.map((c) => ({ c, ps: projects.filter((p) => p.categoryId === c.id) })).filter((g) => g.ps.length > 0),
    [categories, projects],
  );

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
    if (!included.length) return setError(t("Nothing is selected"));
    for (const r of included) {
      if (r.mode === "existing" && r.projectId == null) return setError(t("{name}: choose a project", { name: r.info.name }));
      if (r.mode === "new" && !r.newName.trim()) return setError(t("{name}: enter a project name", { name: r.info.name }));
      if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return setError(t("{name}: enter a date", { name: r.info.name }));
    }
    if (needsUnlock) return setError(t("Unlock the secure section first"));
    const items: ImportItem[] = included.map((r) => ({
      path: r.info.path,
      projectId: r.mode === "existing" ? r.projectId : null,
      newProjectName: r.mode === "new" ? r.newName.trim() : null,
      newProjectCategoryId: r.mode === "new" ? r.categoryId : null,
      label: r.label.trim(),
      versionDate: r.date,
      note: r.note.trim(),
      tags: splitTags(r.tags),
      starred: r.starred,
      password: r.password.trim() || null,
    }));
    setBusy(true);
    try {
      onDone(await api.importItems(items));
    } catch (e) {
      setError(errText(e));
      setBusy(false);
    }
  };

  const allOn = rows.length > 0 && rows.every((r) => r.include);
  const ratio = progress && progress.total > 0 ? progress.done / progress.total : 0;

  return (
    <Modal
      title={"dir" in source ? t("Import folder") : t("Add to the vault")}
      size="wide"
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
            ) : error ? (
              <span className="error-text">{error}</span>
            ) : (
              <span className="hint">{t("Files are copied into the vault; the originals stay where they are.")}</span>
            )}
          </div>
          <Button size="md" onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button size="md" variant="primary" onClick={submit} disabled={busy || loading || !included.length} icon={busy ? <Spinner /> : undefined}>
            {t("Save to the vault")}
            {included.length ? ` (${included.length})` : ""}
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
          <div className="row" style={{ alignItems: "center", marginBottom: 10 }}>
            <label className="check">
              <input type="checkbox" checked={allOn} onChange={(e) => setRows((rs) => rs.map((r) => ({ ...r, include: e.target.checked })))} />
              {count(included.length, "item")} · {formatSize(totalSize)}
            </label>
            <span className="hint" style={{ marginLeft: "auto" }}>
              {t("Project name, date, version and note are taken from the names — adjust them if needed")}
            </span>
          </div>

          {needsUnlock && (
            <form className="banner tone-danger" style={{ alignItems: "center" }} onSubmit={unlock}>
              <IconLock size={16} style={{ flex: "none" }} aria-hidden />
              <span style={{ flex: 1 }}>
                {overview.secureConfigured
                  ? t("Some files go to Secure or have a password — unlock the section:")
                  : t("Secure files and passwords need a master password — create one (8+ characters):")}
              </span>
              <div style={{ width: 220 }}>
                <PasswordInput value={unlockPw} onChange={setUnlockPw} placeholder={t("Master password")} />
              </div>
              <Button type="submit" size="md" disabled={unlocking || !unlockPw} icon={unlocking ? <Spinner /> : undefined}>
                {overview.secureConfigured ? t("Unlock") : t("Create")}
              </Button>
            </form>
          )}

          {rows.map((r, i) => {
            const fileIcon = r.info.isDir ? <IconFolder size={16} /> : isArchive(r.info.format) ? <IconFileZip size={16} /> : <IconFile size={16} />;
            const meta = r.info.isDir
              ? `${t("folder")} · ${count(r.info.fileCount, "file")} · ${formatSize(r.info.size)}`
              : `${r.info.format} · ${formatSize(r.info.size)}`;
            return (
              <div key={r.info.path} className={`irow ${r.include ? "" : "off"}`}>
                <div className="irow-head">
                  <input type="checkbox" checked={r.include} onChange={(e) => update(i, { include: e.target.checked })} aria-label={t("Import")} />
                  {fileIcon}
                  <span className="irow-name" title={r.info.path}>
                    {r.info.name}
                  </span>
                  <span className="irow-meta">{meta}</span>
                </div>
                {r.include && (
                  <>
                    <div className="irow-grid">
                      <select
                        value={r.mode === "new" ? "new" : String(r.projectId ?? "")}
                        onChange={(e) =>
                          e.target.value === "new" ? update(i, { mode: "new" }) : update(i, { mode: "existing", projectId: Number(e.target.value) })
                        }
                        aria-label={t("Project")}
                      >
                        <option value="new">{t("＋ New project")}</option>
                        {grouped.map((g) => (
                          <optgroup key={g.c.id} label={categoryName(g.c)}>
                            {g.ps.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                      <input type="date" value={r.date} onChange={(e) => update(i, { date: e.target.value })} aria-label={t("Version date")} />
                      <input value={r.label} onChange={(e) => update(i, { label: e.target.value })} placeholder={t("Label (v1.0)")} aria-label={t("Version label")} />
                    </div>
                    {r.mode === "new" && (
                      <div className="irow-new" style={{ marginTop: 8 }}>
                        <input
                          value={r.newName}
                          onChange={(e) => update(i, { newName: e.target.value })}
                          placeholder={t("Project name")}
                          aria-label={t("New project name")}
                        />
                        <select value={r.categoryId} onChange={(e) => update(i, { categoryId: Number(e.target.value) })} aria-label={t("Category")}>
                          {categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.secure ? t("{name} (encrypted)", { name: categoryName(c) }) : categoryName(c)}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className="irow-grid2">
                      <input value={r.note} onChange={(e) => update(i, { note: e.target.value })} placeholder={t("Note")} aria-label={t("Note")} />
                      <input value={r.tags} onChange={(e) => update(i, { tags: e.target.value })} placeholder={t("Tags, comma-separated")} aria-label={t("Tags")} />
                      <div style={{ display: "flex", gap: 6 }}>
                        <button type="button" className={`toggle-chip ${r.starred ? "on" : ""}`} onClick={() => update(i, { starred: !r.starred })} title={t("Working version")}>
                          <IconStar size={13} /> {t("working")}
                        </button>
                        {!r.info.isDir && isArchive(r.info.format) && (
                          <button
                            type="button"
                            className={`toggle-chip key ${r.showPw || r.password ? "on" : ""}`}
                            onClick={() => update(i, { showPw: !r.showPw })}
                            title={t("Archive password")}
                          >
                            <IconKey size={13} /> {t("password")}
                          </button>
                        )}
                      </div>
                    </div>
                    {r.showPw && (
                      <div style={{ marginTop: 8, maxWidth: 380 }}>
                        <PasswordInput
                          value={r.password}
                          onChange={(v) => update(i, { password: v })}
                          placeholder={t("Archive password — saved encrypted")}
                        />
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
