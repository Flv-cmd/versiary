import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { IconClipboard, IconCopy, IconCut, IconSelectAll } from "@tabler/icons-react";
import { api } from "../api";
import { t } from "../i18n";

// Replaces the WebView's browser menu (Back, Reload, Save as, Print, Share… in the Windows language) with a small
// menu in the app's language: Cut / Copy / Paste / Select all in text fields, Copy on selected text, nothing elsewhere.

type Field = HTMLInputElement | HTMLTextAreaElement;
type Action = "cut" | "copy" | "paste" | "selectAll";
interface MenuState {
  x: number;
  y: number;
  field: Field | null;
  items: { action: Action; enabled: boolean }[];
}

const TEXT_INPUTS = new Set(["text", "search", "password", "email", "url", "tel", "number", ""]);

function editableField(target: EventTarget | null): Field | null {
  if (target instanceof HTMLTextAreaElement) return target;
  if (target instanceof HTMLInputElement && TEXT_INPUTS.has(target.type)) return target;
  return null;
}

function hasFieldSelection(f: Field) {
  try {
    return f.selectionStart != null && f.selectionEnd != null && f.selectionStart !== f.selectionEnd;
  } catch {
    return false; // number inputs have no selection API
  }
}

export function ContextMenu() {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      const field = editableField(e.target);
      if (field) {
        const locked = field.readOnly || field.disabled;
        const secret = field instanceof HTMLInputElement && field.type === "password";
        const selected = hasFieldSelection(field);
        setMenu({
          x: e.clientX,
          y: e.clientY,
          field,
          items: [
            { action: "cut", enabled: !locked && !secret && selected },
            { action: "copy", enabled: !secret && selected },
            { action: "paste", enabled: !locked },
            { action: "selectAll", enabled: field.value.length > 0 },
          ],
        });
        return;
      }
      const text = window.getSelection()?.toString() ?? "";
      setMenu(text.trim() ? { x: e.clientX, y: e.clientY, field: null, items: [{ action: "copy", enabled: true }] } : null);
    };
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    window.addEventListener("contextmenu", onContextMenu);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", close);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", close);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, []);

  // Keep the menu inside the window.
  const [pos, setPos] = useState({ left: 0, top: 0 });
  useLayoutEffect(() => {
    if (!menu || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setPos({
      left: Math.max(4, Math.min(menu.x, window.innerWidth - r.width - 4)),
      top: Math.max(4, Math.min(menu.y, window.innerHeight - r.height - 4)),
    });
  }, [menu]);

  if (!menu) return null;

  const run = async (action: Action) => {
    const f = menu.field;
    setMenu(null);
    if (f) f.focus();
    if (action === "selectAll") return f?.select();
    if (action === "cut" || action === "copy") {
      document.execCommand(action);
      return;
    }
    if (action === "paste" && f) {
      // Read through the app (navigator.clipboard would show a browser permission prompt).
      const text = await api.readClipboardText().catch(() => "");
      // insertText goes through the browser's editing path: React sees the change and Ctrl+Z still works.
      if (text) document.execCommand("insertText", false, text);
    }
  };

  const labels: Record<Action, [string, string, React.ReactNode]> = {
    cut: [t("Cut"), "Ctrl+X", <IconCut size={15} aria-hidden />],
    copy: [t("Copy"), "Ctrl+C", <IconCopy size={15} aria-hidden />],
    paste: [t("Paste"), "Ctrl+V", <IconClipboard size={15} aria-hidden />],
    selectAll: [t("Select all"), "Ctrl+A", <IconSelectAll size={15} aria-hidden />],
  };

  return (
    <div
      ref={ref}
      className="ctx-menu"
      role="menu"
      style={{ left: pos.left || menu.x, top: pos.top || menu.y }}
      // Keep focus and the text selection where they are while clicking the menu.
      onMouseDown={(e) => e.preventDefault()}
    >
      {menu.items.map(({ action, enabled }) => {
        const [label, keys, icon] = labels[action];
        return (
          <button key={action} role="menuitem" className="ctx-item" disabled={!enabled} onClick={() => run(action)}>
            {icon}
            <span>{label}</span>
            <span className="ctx-keys">{keys}</span>
          </button>
        );
      })}
    </div>
  );
}
