import { useEffect, useState } from "react";
import { IconFile, IconHistory, IconSearch } from "@tabler/icons-react";
import { api, errText } from "../api";
import type { Overview, SearchHit } from "../types";
import { AppIcon, toneForIcon } from "../icons";
import { formatDate } from "../format";
import { categoryName, t } from "../i18n";
import { Spinner } from "../ui";

export function SearchResults({
  query,
  overview,
  onOpen,
}: {
  query: string;
  overview: Overview;
  onOpen: (projectId: number, versionId?: number) => void;
}) {
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setHits(null);
    setError(null);
    api
      .search(query)
      .then((h) => !cancelled && setHits(h))
      .catch((e) => !cancelled && setError(errText(e)));
    return () => {
      cancelled = true;
    };
  }, [query]);

  const cat = (id: number) => overview.categories.find((c) => c.id === id);
  const groups: { title: string; kind: SearchHit["kind"] }[] = [
    { title: t("Projects"), kind: "project" },
    { title: t("Versions"), kind: "version" },
    { title: t("Files inside versions"), kind: "file" },
  ];

  return (
    <div className="page">
      <div className="ph">
        <div className="tile tone-neutral">
          <IconSearch size={18} aria-hidden />
        </div>
        <div>
          <div className="ph-title">“{query}”</div>
          <div className="ph-sub">
            {hits ? t("Found: {n}", { n: hits.length }) : t("Searching…")} · {t("the secure section is not searched")}
          </div>
        </div>
      </div>
      {error && <div className="banner tone-danger">{error}</div>}
      {!hits && !error && (
        <div className="empty">
          <Spinner />
        </div>
      )}
      {hits && hits.length === 0 && (
        <div className="empty">
          <h3>{t("Nothing found")}</h3>
          <p>{t("Search covers project names, notes, tags and file names inside archives and folders.")}</p>
        </div>
      )}
      {hits &&
        groups.map((g) => {
          const list = hits.filter((h) => h.kind === g.kind);
          if (!list.length) return null;
          return (
            <section key={g.kind} className="hits">
              <div className="section-title">
                {g.title}
                <span className="count">{list.length}</span>
              </div>
              {list.map((h, i) => {
                const c = cat(h.categoryId);
                return (
                  <button key={`${h.kind}-${h.versionId ?? h.projectId}-${i}`} className="hit" onClick={() => onOpen(h.projectId, h.versionId ?? undefined)}>
                    <div className={`tile sm tone-${toneForIcon(c?.icon)}`}>
                      {h.kind === "project" ? <AppIcon name={c?.icon} size={16} /> : h.kind === "version" ? <IconHistory size={16} /> : <IconFile size={16} />}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div className="hit-title">{h.title}</div>
                      <div className="hit-detail">
                        {h.kind === "project"
                          ? c && categoryName(c)
                          : h.kind === "file"
                            ? `${h.projectName} · ${t("version from {date}", { date: formatDate(h.detail) })}`
                            : `${h.projectName} · ${h.detail.replace(/^\d{4}-\d{2}-\d{2}/, (d) => formatDate(d))}`}
                      </div>
                    </div>
                  </button>
                );
              })}
            </section>
          );
        })}
    </div>
  );
}
