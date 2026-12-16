"use client";

import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/* ============================================================
   Toast —— Linear 式克制动效：底部右侧浮出，200ms 位移+透明
   ============================================================ */

export type ToastVariant = "default" | "success" | "error";

export interface ToastOptions {
  title: string;
  description?: string;
  variant?: ToastVariant;
  /** 毫秒，默认 4000 */
  duration?: number;
}

interface ToastItem extends Required<Pick<ToastOptions, "title" | "variant" | "duration">> {
  id: number;
  description?: string;
}

interface ToastContextValue {
  toast: (options: ToastOptions) => void;
}

const ToastContext = React.createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = React.useContext(ToastContext);
  if (!ctx) throw new Error("useToast 必须在 <ToastProvider> 内使用");
  return ctx;
}

let nextId = 1;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);

  const dismiss = React.useCallback((id: number) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = React.useCallback(
    (options: ToastOptions) => {
      const item: ToastItem = {
        id: nextId++,
        title: options.title,
        description: options.description,
        variant: options.variant ?? "default",
        duration: options.duration ?? 4000,
      };
      setItems((prev) => [...prev.slice(-4), item]);
    },
    [],
  );

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <ToastViewport items={items} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
}

function ToastViewport({
  items,
  onDismiss,
}: {
  items: ToastItem[];
  onDismiss: (id: number) => void;
}) {
  return (
    <div
      aria-live="polite"
      aria-label="通知"
      className="pointer-events-none fixed right-4 bottom-4 z-[100] flex w-[340px] flex-col gap-2"
    >
      {items.map((t) => (
        <ToastCard key={t.id} item={t} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  React.useEffect(() => {
    const timer = setTimeout(() => onDismiss(item.id), item.duration);
    return () => clearTimeout(timer);
  }, [item.id, item.duration, onDismiss]);

  return (
    <div
      role="status"
      className="pointer-events-auto flex animate-toast-in items-start gap-3 rounded-card border border-hairline bg-surface-3 px-4 py-3 shadow-toast"
      style={{ boxShadow: "var(--tl-shadow-toast), inset 0 1px 0 var(--tl-overlay-highlight)" }}
    >
      {item.variant !== "default" && (
        <span
          aria-hidden
          className={cn(
            "mt-[6px] size-[6px] shrink-0 rounded-full",
            item.variant === "success" && "bg-success",
            item.variant === "error" && "bg-error",
          )}
        />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-[13px] leading-5 font-medium text-ink">{item.title}</p>
        {item.description && (
          <p className="mt-0.5 text-[12px] leading-[18px] text-ink-subtle">{item.description}</p>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        aria-label="关闭通知"
        className="shrink-0 rounded-btn text-ink-tertiary transition-colors duration-150 hover:text-ink-subtle"
      >
        <X size={12} strokeWidth={1.5} aria-hidden />
      </button>
    </div>
  );
}
