// Small pop-up confirmations ("Added to your applications") so every action gets feedback.
import { useSyncExternalStore } from "react";
import { Icon } from "./icons";

interface ToastItem {
  id: number;
  text: string;
  kind: "good" | "bad" | "info";
  action?: { label: string; href: string };
}

let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function toast(text: string, opts: { kind?: ToastItem["kind"]; action?: ToastItem["action"]; ms?: number } = {}) {
  const item: ToastItem = { id: nextId++, text, kind: opts.kind ?? "good", action: opts.action };
  items = [...items.slice(-2), item];
  emit();
  setTimeout(() => {
    items = items.filter((i) => i.id !== item.id);
    emit();
  }, opts.ms ?? 4000);
}

export function Toaster() {
  const list = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => items,
  );
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          <Icon name={t.kind === "bad" ? "x" : t.kind === "info" ? "bell" : "check"} size={16} />
          <span>{t.text}</span>
          {t.action && <a href={t.action.href} onClick={() => { items = items.filter((i) => i.id !== t.id); emit(); }}>{t.action.label}</a>}
        </div>
      ))}
    </div>
  );
}
