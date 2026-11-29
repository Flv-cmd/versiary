import { forwardRef } from "react";
import {
  IconAlertTriangle,
  IconArrowsDiff,
  IconDownload,
  IconExternalLink,
  IconFile,
  IconFileZip,
  IconFolder,
  IconFolderOpen,
  IconKey,
  IconPencil,
  IconStar,
  IconTrash,
} from "@tabler/icons-react";
import type { Version } from "../types";
import { count, formatDate, formatLabel, formatSize } from "../format";
import { t } from "../i18n";
import { Badge, Button, tagTone } from "../ui";

export type VersionAction = "contents" | "export" | "compare" | "open" | "password" | "edit" | "delete";

function changesText(v: Version): string | null {
  if (!v.changes) return null;
  const n = v.changes.added + v.changes.removed + v.changes.changed;
  return n === 0 ? t("no changes") : t("{n} changed", { n: count(n, "file") });
}

function indexWarning(v: Version): string | null {
  if (v.indexStatus === "needs_password") return t("The archive's table of contents is encrypted — open “Contents” and enter the password.");
  if (v.indexStatus === "bad_password") return t("The password didn't fit the archive; the table of contents wasn't read.");
  if (v.indexStatus.startsWith("error")) return t("Couldn't read the table of contents: {msg}", { msg: v.indexStatus.slice(6).trim() });
  return null;
}

export const VersionCard = forwardRef<
  HTMLDivElement,
  {
    v: Version;
    isLatest: boolean;
    expanded: boolean;
    flash: boolean;
    canCompare: boolean;
    onToggle: () => void;
    onAction: (a: VersionAction) => void;
  }
>(function VersionCard({ v, isLatest, expanded, flash, canCompare, onToggle, onAction }, ref) {
  const meta = [formatLabel(v.kind, v.format), formatSize(v.size)];
  if (v.kind === "folder") meta.push(count(v.fileCount, "file"));
  const ch = changesText(v);
  if (ch) meta.push(ch);
  const warn = expanded ? indexWarning(v) : null;
  const isArchive = v.kind === "file" && ["zip", "7z", "rar"].includes(v.format);

  return (
    <div
      ref={ref}
      className={`vcard ${expanded ? "expanded" : ""} ${flash ? "flash" : ""}`}
      onClick={() => !expanded && onToggle()}
      tabIndex={expanded ? -1 : 0}
      onKeyDown={(e) => {
        if (!expanded && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onToggle();
        }
      }}
    >
      <div className="vrow" onClick={() => expanded && onToggle()} style={{ cursor: "pointer" }}>
        <span className="vdate">{formatDate(v.versionDate)}</span>
        {v.label && <span className="vlabel">{v.label}</span>}
        {isLatest && <Badge tone="success">{t("latest")}</Badge>}
        {v.tags.map((tag) => (
          <Badge key={tag} tone={tagTone(tag)}>
            {tag}
          </Badge>
        ))}
        {v.starred && <Badge icon={<IconStar size={11} aria-hidden />}>{t("working")}</Badge>}
        <span className="vmeta">
          {v.hasPassword && <IconKey size={12} aria-label={t("Password saved")} />}
          {meta.join(" · ")}
        </span>
      </div>
      {v.note && <div className="vnote">{v.note}</div>}

      {expanded && (
        <>
          <div className="vfile">
            {v.kind === "folder" ? (
              <IconFolder size={14} aria-hidden />
            ) : isArchive ? (
              <IconFileZip size={14} aria-hidden />
            ) : (
              <IconFile size={14} aria-hidden />
            )}
            {v.originalName}
          </div>
          {warn && (
            <div className="vwarn">
              <IconAlertTriangle size={14} aria-hidden />
              {warn}
            </div>
          )}
          <div className="vactions">
            <Button icon={<IconFolderOpen size={14} />} onClick={() => onAction("contents")}>
              {t("Contents")}
            </Button>
            <Button icon={<IconDownload size={14} />} onClick={() => onAction("export")}>
              {t("Extract")}
            </Button>
            <Button
              icon={<IconArrowsDiff size={14} />}
              onClick={() => onAction("compare")}
              disabled={!canCompare}
              title={canCompare ? undefined : t("You need at least one more version")}
            >
              {t("Compare")}
            </Button>
            <Button icon={<IconExternalLink size={14} />} onClick={() => onAction("open")}>
              {t("Open")}
            </Button>
            <span className="spacer" />
            <Button variant="ghost" iconOnly icon={<IconKey size={15} />} onClick={() => onAction("password")} aria-label={t("Archive password")} title={t("Archive password")} />
            <Button variant="ghost" iconOnly icon={<IconPencil size={15} />} onClick={() => onAction("edit")} aria-label={t("Edit")} title={t("Edit")} />
            <Button variant="ghost" iconOnly icon={<IconTrash size={15} />} onClick={() => onAction("delete")} aria-label={t("Delete version")} title={t("Delete version")} />
          </div>
        </>
      )}
    </div>
  );
});
