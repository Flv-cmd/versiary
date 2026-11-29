import { useEffect, useMemo, useState } from "react";
import { IconInfoCircle } from "@tabler/icons-react";
import { api, errText } from "../api";
import type { DiffItem, DiffResult, Version } from "../types";
import { formatDate, formatSize } from "../format";
import { Field, Modal, Spinner } from "../ui";

function versionTitle(v: Version) {
  return `${formatDate(v.versionDate)}${v.label ? ` · ${v.label}` : ""} — ${v.originalName}`;
}

function DiffList({ items, mark, color, limit = 400 }: { items: DiffItem[]; mark: string; color: string; limit?: number }) {
  return (
    <>
      {items.slice(0, limit).map((d) => (
        <div key={d.path} className="diff-row">
          <span className="mark" style={{ color }}>
            {mark}
          </span>
          <span className="path">{d.path}</span>
          <span className="size">
            {d.sizeA != null && d.sizeB != null
              ? `${formatSize(d.sizeA)} → ${formatSize(d.sizeB)}`
              : formatSize((d.sizeB ?? d.sizeA) as number)}
          </span>
        </div>
      ))}
      {items.length > limit && <div className="hint" style={{ padding: "4px 6px" }}>…и ещё {items.length - limit}</div>}
    </>
  );
}

/** Сравнение версии с другой версией того же проекта. */
export function CompareDialog({ version, versions, onClose }: { version: Version; versions: Version[]; onClose: () => void }) {
  const idx = versions.findIndex((v) => v.id === version.id);
  const others = versions.filter((v) => v.id !== version.id);
  // По умолчанию — с предыдущей (более старой) версией.
  const [otherId, setOtherId] = useState<number>((versions[idx + 1] ?? versions[idx - 1] ?? others[0]).id);
  const [res, setRes] = useState<DiffResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [older, newer] = useMemo(() => {
    const oi = versions.findIndex((v) => v.id === otherId);
    // Список отсортирован от новых к старым: больший индекс — старее.
    return oi > idx ? [versions[oi], version] : [version, versions[oi]];
  }, [otherId, idx, version, versions]);

  useEffect(() => {
    setRes(null);
    setError(null);
    api.compare(older.id, newer.id).then(setRes).catch((e) => setError(errText(e)));
  }, [older.id, newer.id]);

  return (
    <Modal title="Сравнение версий" size="mid" onClose={onClose}>
      <div className="stack">
        <div className="grid2">
          <div className="field">
            <span className="label">Старая</span>
            <div className="readonly-box" title={versionTitle(older)}>
              {versionTitle(older)}
            </div>
          </div>
          <div className="field">
            <span className="label">Новая</span>
            <div className="readonly-box" title={versionTitle(newer)}>
              {versionTitle(newer)}
            </div>
          </div>
        </div>
        <Field label="Сравнить выбранную версию с">
          <select value={otherId} onChange={(e) => setOtherId(Number(e.target.value))}>
            {others.map((v) => (
              <option key={v.id} value={v.id}>
                {versionTitle(v)}
              </option>
            ))}
          </select>
        </Field>

        {error && <div className="banner tone-danger">{error}</div>}
        {!res && !error && (
          <div className="empty">
            <Spinner />
          </div>
        )}
        {res && (
          <>
            <div className="metrics">
              <div className="metric">
                <div className="metric-label">Добавлено</div>
                <div className="metric-value" style={{ color: "var(--text-success)" }}>
                  {res.added.length}
                </div>
              </div>
              <div className="metric">
                <div className="metric-label">Удалено</div>
                <div className="metric-value" style={{ color: "var(--text-danger)" }}>
                  {res.removed.length}
                </div>
              </div>
              <div className="metric">
                <div className="metric-label">Изменено</div>
                <div className="metric-value" style={{ color: "var(--text-warning)" }}>
                  {res.changed.length}
                </div>
              </div>
              <div className="metric">
                <div className="metric-label">Без изменений</div>
                <div className="metric-value">{res.same}</div>
              </div>
            </div>
            {res.bySizeOnly && (
              <div className="banner tone-neutral">
                <IconInfoCircle size={15} style={{ flex: "none", marginTop: 1 }} aria-hidden />
                <span>У части файлов нет контрольных сумм, их сравнили только по размеру.</span>
              </div>
            )}
            {res.added.length + res.removed.length + res.changed.length > 0 ? (
              <div className="tree">
                <DiffList items={res.changed} mark="~" color="var(--text-warning)" />
                <DiffList items={res.added} mark="+" color="var(--text-success)" />
                <DiffList items={res.removed} mark="−" color="var(--text-danger)" />
              </div>
            ) : (
              <div className="banner tone-success">Содержимое версий совпадает.</div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
