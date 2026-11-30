import logo from "../assets/logo.svg";
import { useEffect, useRef, useState } from "react";
import { IconFolderPlus, IconLayoutGrid, IconLock, IconLockOpen, IconPlus, IconSearch, IconSettings } from "@tabler/icons-react";
import type { Overview, View } from "../types";
import { AppIcon } from "../icons";
import { formatSize } from "../format";
import { categoryName, t } from "../i18n";

export function Sidebar({
  overview,
  view,
  onNavigate,
  onSearch,
  onNewCategory,
  onImportFolder,
}: {
  overview: Overview;
  view: View;
  onNavigate: (v: View) => void;
  onSearch: (q: string) => void;
  onNewCategory: () => void;
  onImportFolder: () => void;
}) {
  const [q, setQ] = useState(view.kind === "search" ? view.query : "");
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (view.kind !== "search") setQ("");
  }, [view.kind]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const changeQuery = (value: string) => {
    setQ(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (value.trim().length >= 2) onSearch(value.trim());
      else if (!value.trim() && view.kind === "search") onNavigate({ kind: "all" });
    }, 250);
  };

  const activeCat = view.kind === "category" ? view.id : null;
  const saved = overview.originalSize - overview.storedSize;
  // While the secure section is locked, its projects aren't counted in "All" either.
  const hiddenSecure = overview.secureUnlocked ? 0 : overview.categories.filter((c) => c.secure).reduce((s, c) => s + c.projectCount, 0);

  return (
    <aside className="sidebar">
      <div className="brand">
        <img className="brand-logo" src={logo} alt="" aria-hidden />
        Versiary
      </div>

      <div className="search">
        <IconSearch size={14} />
        <input
          ref={inputRef}
          value={q}
          placeholder={t("Search")}
          onChange={(e) => changeQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && q.trim().length >= 2) onSearch(q.trim());
            if (e.key === "Escape") changeQuery("");
          }}
          aria-label={t("Search the vault")}
        />
        {!q && <kbd>Ctrl K</kbd>}
      </div>

      <button className={`nav-item ${view.kind === "all" ? "active" : ""}`} onClick={() => onNavigate({ kind: "all" })}>
        <IconLayoutGrid size={16} aria-hidden />
        <span className="nav-name">{t("All")}</span>
        <span className="count">{overview.projectCount - hiddenSecure}</span>
      </button>

      {overview.categories.map((c) => (
        <button
          key={c.id}
          className={`nav-item ${activeCat === c.id ? "active" : ""}`}
          onClick={() => onNavigate({ kind: "category", id: c.id })}
        >
          {c.secure ? (
            overview.secureUnlocked ? <IconLockOpen size={16} aria-hidden /> : <IconLock size={16} aria-hidden />
          ) : (
            <AppIcon name={c.icon} />
          )}
          <span className="nav-name">{categoryName(c)}</span>
          {/* While the section is locked, even the number of secure projects stays hidden. */}
          {!(c.secure && !overview.secureUnlocked) && <span className="count">{c.projectCount}</span>}
        </button>
      ))}

      <button className="nav-item" onClick={onNewCategory} style={{ color: "var(--text-muted)" }}>
        <IconPlus size={16} aria-hidden />
        <span className="nav-name">{t("Category")}</span>
      </button>

      <div className="sidebar-tools">
        <button className="nav-item" onClick={onImportFolder}>
          <IconFolderPlus size={16} aria-hidden />
          <span className="nav-name">{t("Import folder")}</span>
        </button>
        <button className={`nav-item ${view.kind === "settings" ? "active" : ""}`} onClick={() => onNavigate({ kind: "settings" })}>
          <IconSettings size={16} aria-hidden />
          <span className="nav-name">{t("Settings")}</span>
        </button>
      </div>

      <div className="sidebar-footer">
        {formatSize(overview.storedSize)}
        {saved > 1024 * 1024 ? ` · ${t("saved {size}", { size: formatSize(saved) })}` : ""}
      </div>
    </aside>
  );
}
