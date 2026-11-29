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

export type Tone = "accent" | "success" | "pro" | "warning" | "danger" | "neutral";

// ------------------------------------------------ кнопки и бейджи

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

/** Цвет тега: «Claude» фиолетовый, «до …» жёлтый, остальное по хэшу. */
export function tagTone(tag: string): Tone {
  const t = tag.toLowerCase();
  if (t.startsWith("до ")) return "warning";
  if (/claude|клауд|cloude|клод|gpt|ai/.test(t)) return "pro";
  if (/final|финал|релиз|release|prod|актуал/.test(t)) return "success";
  if (/broken|сломан|баг|bug|не работает|ошибк/.test(t)) return "danger";
  let h = 0;
  for (const ch of t) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (["accent", "pro", "warning", "neutral"] as Tone[])[h % 4];
}

// ------------------------------------------------ модальное окно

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
    // Фокус ставим один раз при открытии.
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
          <Button variant="ghost" iconOnly icon={<IconX size={16} />} onClick={onClose} aria-label="Закрыть" />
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
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Скрыть пароль" : "Показать пароль"} tabIndex={-1}>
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

/** Подписка на события прогресса долгих операций Rust. */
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

// ------------------------------------------------ уведомления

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
  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((t) => t.id !== id)), []);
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
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`}>
            {t.tone === "success" ? (
              <IconCircleCheck className="toast-icon" size={18} />
            ) : t.tone === "error" ? (
              <IconAlertTriangle className="toast-icon" size={18} />
            ) : (
              <IconInfoCircle className="toast-icon" size={18} />
            )}
            <div className="toast-text">{t.text}</div>
            {t.action && (
              <Button
                onClick={() => {
                  t.action!.onClick();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </Button>
            )}
            <Button variant="ghost" iconOnly icon={<IconX size={14} />} onClick={() => dismiss(t.id)} aria-label="Закрыть" />
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function Spinner() {
  return <span className="spinner" aria-label="Загрузка" />;
}
