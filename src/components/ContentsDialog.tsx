import { useEffect, useMemo, useState, type FormEvent } from "react";
import { IconChevronDown, IconChevronRight, IconFile, IconFolder, IconFolderOpen, IconLock, IconSearch } from "@tabler/icons-react";
import { api, errText } from "../api";
import type { Contents, Entry, Version } from "../types";
import { count, formatSize } from "../format";
import { t } from "../i18n";
import { Button, Modal, PasswordInput, Spinner } from "../ui";

interface Node {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  files: number;
  children: Map<string, Node>;
}

function buildTree(entries: Entry[]): Node {
  const root: Node = { name: "", path: "", isDir: true, size: 0, files: 0, children: new Map() };
  for (const e of entries) {
    const parts = e.path.split("/").filter(Boolean);
    let cur = root;
    parts.forEach((part, i) => {
      const last = i === parts.length - 1;
      let next = cur.children.get(part);
      if (!next) {
        next = {
          name: part,
          path: parts.slice(0, i + 1).join("/"),
          isDir: !last || e.isDir,
          size: 0,
          files: 0,
          children: new Map(),
        };
        cur.children.set(part, next);
      }
      if (last && !e.isDir) next.size = e.size;
      cur = next;
    });
  }
  const sum = (n: Node): void => {
    if (!n.isDir) return;
    n.size = 0;
    n.files = 0;
    for (const c of n.children.values()) {
      sum(c);
      n.size += c.size;
      n.files += c.isDir ? c.files : 1;
    }
  };
  sum(root);
  return root;
}

function sorted(n: Node): Node[] {
  return [...n.children.values()].sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name, "ru") : a.isDir ? -1 : 1));
}

function TreeRows({ node, depth, open, toggle }: { node: Node; depth: number; open: Set<string>; toggle: (p: string) => void }) {
  return (
    <>
      {sorted(node).map((c) => {
        const isOpen = open.has(c.path);
        return (
          <div key={c.path}>
            <div
              className={`tree-row ${c.isDir ? "dir" : ""}`}
              style={{ paddingLeft: 6 + depth * 16 }}
              onClick={() => c.isDir && toggle(c.path)}
            >
              {c.isDir ? (isOpen ? <IconChevronDown size={13} /> : <IconChevronRight size={13} />) : <span style={{ width: 13 }} />}
              {c.isDir ? isOpen ? <IconFolderOpen size={15} /> : <IconFolder size={15} /> : <IconFile size={15} />}
              <span className="name">{c.name}</span>
              <span className="size">
                {c.isDir ? `${c.files} · ` : ""}
                {formatSize(c.size)}
              </span>
            </div>
            {c.isDir && isOpen && <TreeRows node={c} depth={depth + 1} open={open} toggle={toggle} />}
          </div>
        );
      })}
    </>
  );
}

export function ContentsDialog({
  version,
  secureUnlocked,
  onClose,
  onChanged,
}: {
  version: Version;
  secureUnlocked: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [data, setData] = useState<Contents | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [pw, setPw] = useState("");
  const [savePw, setSavePw] = useState(secureUnlocked);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.contents(version.id).then(setData).catch((e) => setError(errText(e)));
  }, [version.id]);

  const tree = useMemo(() => (data ? buildTree(data.entries) : null), [data]);

  // A single top-level folder is expanded right away.
  useEffect(() => {
    if (!tree) return;
    const top = sorted(tree);
    if (top.length === 1 && top[0].isDir) setOpen(new Set([top[0].path]));
  }, [tree]);

  const fileCount = data?.entries.filter((e) => !e.isDir).length ?? 0;
  const totalSize = data?.entries.reduce((s, e) => s + (e.isDir ? 0 : e.size), 0) ?? 0;
  const q = filter.trim().toLowerCase();
  const matches = q && data ? data.entries.filter((e) => !e.isDir && e.path.toLowerCase().includes(q)) : [];

  const unlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!pw.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.reindex(version.id, pw, savePw && secureUnlocked);
      setData(res);
      if (res.indexStatus === "bad_password") setError(t("Wrong password"));
      else onChanged();
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const needsPw = data && (data.indexStatus === "needs_password" || data.indexStatus === "bad_password");

  return (
    <Modal title={t("Contents: {name}", { name: version.originalName })} size="mid" onClose={onClose}>
      {!data && !error && (
        <div className="empty">
          <Spinner />
        </div>
      )}
      {error && !needsPw && <div className="banner tone-danger">{error}</div>}
      {data && (
        <div className="stack">
          {needsPw && (
            <form className="banner tone-warning" style={{ flexDirection: "column", gap: 8 }} onSubmit={unlock}>
              <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <IconLock size={15} aria-hidden /> {t("The archive's table of contents is encrypted. Enter the archive password to see the files.")}
              </span>
              <div className="row" style={{ alignItems: "center" }}>
                <div style={{ flex: 1 }}>
                  <PasswordInput value={pw} onChange={setPw} placeholder={t("Archive password")} autoFocus />
                </div>
                <Button type="submit" size="md" disabled={busy} icon={busy ? <Spinner /> : undefined}>
                  {t("Read")}
                </Button>
              </div>
              <label className="check" title={secureUnlocked ? undefined : t("Unlock the Secure section to save passwords")}>
                <input type="checkbox" checked={savePw && secureUnlocked} disabled={!secureUnlocked} onChange={(e) => setSavePw(e.target.checked)} />
                {t("Save the password (encrypted)")}
              </label>
              {error && <span className="error-text">{error}</span>}
            </form>
          )}
          {data.indexStatus.startsWith("error") && (
            <div className="banner tone-danger">{t("Couldn't read the table of contents: {msg}", { msg: data.indexStatus.slice(6) })}</div>
          )}
          <div className="row" style={{ alignItems: "center" }}>
            <div className="search" style={{ flex: 1, margin: 0 }}>
              <IconSearch size={14} />
              <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t("Find a file")} />
            </div>
            <span className="hint" style={{ whiteSpace: "nowrap" }}>
              {count(fileCount, "file")} · {formatSize(totalSize)}
            </span>
          </div>
          <div className="tree">
            {q ? (
              matches.length ? (
                matches.slice(0, 500).map((e) => (
                  <div key={e.path} className="tree-row">
                    <IconFile size={15} />
                    <span className="name">{e.path}</span>
                    <span className="size">{formatSize(e.size)}</span>
                  </div>
                ))
              ) : (
                <div className="hint" style={{ padding: 10 }}>
                  {t("Nothing found")}
                </div>
              )
            ) : tree && tree.children.size ? (
              <TreeRows
                node={tree}
                depth={0}
                open={open}
                toggle={(p) =>
                  setOpen((s) => {
                    const n = new Set(s);
                    if (n.has(p)) n.delete(p);
                    else n.add(p);
                    return n;
                  })
                }
              />
            ) : (
              <div className="hint" style={{ padding: 10 }}>
                {t("The file list is unavailable")}
              </div>
            )}
            {q && matches.length > 500 && <div className="hint" style={{ padding: 8 }}>{t("Showing the first 500 of {n}", { n: matches.length })}</div>}
          </div>
        </div>
      )}
    </Modal>
  );
}
