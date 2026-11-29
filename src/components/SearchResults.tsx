import { useEffect, useState } from "react";
import { IconFile, IconHistory, IconSearch } from "@tabler/icons-react";
import { api, errText } from "../api";
import type { Overview, SearchHit } from "../types";
import { AppIcon, toneForIcon } from "../icons";
import { formatDate } from "../format";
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
    { title: "Проекты", kind: "project" },
    { title: "Версии", kind: "version" },
    { title: "Файлы внутри версий", kind: "file" },
  ];

  return (
    <div className="page">
      <div className="ph">
        <div className="tile tone-neutral">
          <IconSearch size={18} aria-hidden />
        </div>
        <div>
          <div className="ph-title">«{query}»</div>
          <div className="ph-sub">{hits ? `Найдено: ${hits.length}` : "Ищу…"} · секретный раздел в поиск не входит</div>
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
          <h3>Ничего не нашлось</h3>
          <p>Поиск идёт по названиям проектов, заметкам, тегам и именам файлов внутри архивов и папок.</p>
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
                          ? c?.name
                          : h.kind === "file"
                            ? `${h.projectName} · версия от ${formatDate(h.detail)}`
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
