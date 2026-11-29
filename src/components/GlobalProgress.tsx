import { useEffect, useState } from "react";
import { ProgressBar, useProgress } from "../ui";
import { formatSize } from "../format";
import { t } from "../i18n";

/** Progress card for export, open and verify (import shows its own). */
export function GlobalProgress() {
  const p = useProgress(["export", "open", "verify"]);
  const titles = { export: t("Extracting"), open: t("Preparing to open"), verify: t("Integrity check"), import: t("Import") };
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!p) return;
    const finished = p.index >= p.count && p.done >= p.total;
    if (!finished) {
      setVisible(true);
      return;
    }
    const timer = setTimeout(() => setVisible(false), 700);
    return () => clearTimeout(timer);
  }, [p]);

  if (!p || !visible) return null;
  const ratio = p.total > 0 ? p.done / p.total : 0;
  return (
    <div className="toasts" style={{ left: 240, right: "auto" }}>
      <div className="toast" style={{ flexDirection: "column", alignItems: "stretch", minWidth: 320 }}>
        <div className="progress-label">
          <span>
            {titles[p.op]}: {p.label}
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
