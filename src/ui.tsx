import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { listen } from "@tauri-apps/api/event";
import { IconAlertTriangle, IconCircleCheck, IconEye, IconEyeOff, IconInfoCircle, IconX } from "@tabler/icons-react";
import type { ProgressEvent } from "./types";
import { t } from "./i18n";

export type Tone = "accent" | "success" | "pro" | "warning" | "danger" | "neutral";

// ------------------------------------------------ buttons and badges

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "primary" | "danger" | "ghost";
  size?: "sm" | "md";
  icon?: ReactNode;
  iconOnly?: boolean;
};

export function Button({ variant = "default", size = "sm", icon, iconOnly, className, children, ...rest }: BtnProps) {
  const cls = ["btn", variant !== "default" && variant, size === "md" && "md", iconOnly && "icon", className]
    .filter(Boolean)
    .join(" ");
  return (
    <button type="button" className={cls} {...rest}>
      {icon}
      {children}
    </button>
  );
}

export function Badge({ tone = "neutral", icon, children }: { tone?: Tone; icon?: ReactNode; children: ReactNode }) {
  return (
    <span className={`badge tone-${tone}`}>
      {icon}
      {children}
    </span>
  );
}

/** Tag colour: "Claude" violet, "before …" yellow, the rest by hash. */
export function tagTone(tag: string): Tone {
  const s = tag.toLowerCase();
  if (s.startsWith("до ") || s.startsWith("before ") || s.startsWith("pre-")) return "warning";
  if (/claude|клауд|cloude|клод|gpt|ai/.test(s)) return "pro";
  if (/final|финал|релиз|release|prod|актуал/.test(s)) return "success";
  if (/broken|сломан|баг|bug|не работает|ошибк/.test(s)) return "danger";
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (["accent", "pro", "warning", "neutral"] as Tone[])[h % 4];
}

// ------------------------------------------------ modal

export function Modal({
  title,
  icon,
  onClose,
  children,
  footer,
  size,
  closeOnBackdrop = true,
}: {
  title: ReactNode;
  icon?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: "wide" | "mid";
  closeOnBackdrop?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const first = ref.current?.querySelector<HTMLElement>("input:not([type=checkbox]), textarea, select");
    first?.focus();
    return () => window.removeEventListener("keydown", onKey);
    // Focus is set once, when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`modal ${size ?? ""}`} role="dialog" aria-modal="true" ref={ref}>
        <div className="modal-head">
          {icon}
          <span>{title}</span>
          <Button variant="ghost" iconOnly icon={<IconX size={16} />} onClick={onClose} aria-label={t("Close")} />
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      {children}
      {error ? <span className="error-text">{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </label>
  );
}

export function PasswordInput(props: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  autoComplete?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw-field">
      <input
        type={show ? "text" : "password"}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        placeholder={props.placeholder}
        autoFocus={props.autoFocus}
        disabled={props.disabled}
        autoComplete={props.autoComplete ?? "off"}
        spellCheck={false}
      />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? t("Hide password") : t("Show password")} tabIndex={-1}>
        {show ? <IconEyeOff size={16} /> : <IconEye size={16} />}
      </button>
    </div>
  );
}

export function ProgressBar({ value }: { value: number }) {
  return (
    <div className="progress" role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  );
}

/** Subscribes to progress events of long Rust operations. */
export function useProgress(ops: ProgressEvent["op"][]): ProgressEvent | null {
  const [p, setP] = useState<ProgressEvent | null>(null);
  const key = ops.join(",");
  useEffect(() => {
    const unlisten = listen<ProgressEvent>("vault-progress", (e) => {
      if (key.split(",").includes(e.payload.op)) setP(e.payload);
    });
    return () => {
      unlisten.then((f) => f());
    };
  }, [key]);
  return p;
}

// ------------------------------------------------ toasts

interface ToastData {
  id: number;
  text: string;
  tone: "success" | "error" | "info";
  action?: { label: string; onClick: () => void };
}

type ToastFn = (text: string, tone?: ToastData["tone"], action?: ToastData["action"]) => void;

const ToastCtx = createContext<ToastFn>(() => {});

export function useToast() {
  return useContext(ToastCtx);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastData[]>([]);
  const nextId = useRef(1);
  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const toast = useCallback<ToastFn>(
    (text, tone = "success", action) => {
      const id = nextId.current++;
      setItems((xs) => [...xs.slice(-3), { id, text, tone, action }]);
      setTimeout(() => dismiss(id), tone === "error" ? 9000 : action ? 7000 : 4000);
    },
    [dismiss],
  );
  return (
    <ToastCtx.Provider value={toast}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((item) => (
          <div key={item.id} className={`toast ${item.tone}`}>
            {item.tone === "success" ? (
              <IconCircleCheck className="toast-icon" size={18} />
            ) : item.tone === "error" ? (
              <IconAlertTriangle className="toast-icon" size={18} />
            ) : (
              <IconInfoCircle className="toast-icon" size={18} />
            )}
            <div className="toast-text">{item.text}</div>
            {item.action && (
              <Button
                onClick={() => {
                  item.action!.onClick();
                  dismiss(item.id);
                }}
              >
                {item.action.label}
              </Button>
            )}
            <Button variant="ghost" iconOnly icon={<IconX size={14} />} onClick={() => dismiss(item.id)} aria-label={t("Close")} />
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function Spinner() {
  return <span className="spinner" aria-label={t("Loading")} />;
}
