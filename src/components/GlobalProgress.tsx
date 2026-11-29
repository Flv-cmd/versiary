import { useEffect, useState } from "react";
import { ProgressBar, useProgress } from "../ui";
import { formatSize } from "../format";

const TITLES = { export: "Извлечение", open: "Подготовка к открытию", verify: "Проверка целостности", import: "Импорт" };

/** Плашка прогресса для выгрузки, открытия и проверки (импорт показывает свой). */
export function GlobalProgress() {
  const p = useProgress(["export", "open", "verify"]);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!p) return;
    const finished = p.index >= p.count && p.done >= p.total;
    if (!finished) {
      setVisible(true);
      return;
    }
    const t = setTimeout(() => setVisible(false), 700);
    return () => clearTimeout(t);
  }, [p]);

  if (!p || !visible) return null;
  const ratio = p.total > 0 ? p.done / p.total : 0;
  return (
    <div className="toasts" style={{ left: 240, right: "auto" }}>
      <div className="toast" style={{ flexDirection: "column", alignItems: "stretch", minWidth: 320 }}>
        <div className="progress-label">
          <span>
            {TITLES[p.op]}: {p.label}
          </span>
          <span>
            {formatSize(p.done)} / {formatSize(p.total)}
          </span>
        </div>
        <ProgressBar value={ratio} />
      </div>
    </div>
  );
}
