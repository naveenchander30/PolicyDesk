"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

export type ToastType = "success" | "error" | "info";

export interface ToastAction {
  label: string;
  onClick: () => Promise<void>;
}

export interface Toast {
  id: number;
  message: string;
  type: ToastType;
  action?: ToastAction;
  exiting?: boolean;
}

interface ToastContextValue {
  addToast: (message: string, type?: ToastType, action?: ToastAction) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

let nextId = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  // Nothing may run any more once the page is gone.
  useEffect(() => {
    const waiting = timers.current;
    return () => waiting.forEach(clearTimeout);
  }, []);

  const later = useCallback((work: () => void, ms: number) => {
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      work();
    }, ms);
    timers.current.add(timer);
  }, []);

  const removeToast = useCallback((id: number) => {
    setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, exiting: true } : t)));
    later(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 300);
  }, [later]);

  const addToast = useCallback(
    (message: string, type: ToastType = "info", action?: ToastAction) => {
      const id = nextId++;
      setToasts((prev) => [...prev, { id, message, type, action }]);
      // A reason has to be read and a button has to be reached, so both stay longer.
      later(() => removeToast(id), action || type === "error" ? 8000 : 4000);
    },
    [later, removeToast]
  );

  const renderToast = (t: Toast) => <ToastItem key={t.id} toast={t} onDismiss={() => removeToast(t.id)} />;

  return (
    <ToastContext.Provider value={{ addToast }}>
      {children}
      {/* Screen readers announce changes only inside regions that already exist, so both are always here. */}
      <div className="toast-container">
        <div role="status">{toasts.filter((t) => t.type !== "error").map(renderToast)}</div>
        <div role="alert">{toasts.filter((t) => t.type === "error").map(renderToast)}</div>
      </div>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }) {
  const { message, type, action, exiting } = toast;
  const [isBusy, setIsBusy] = useState(false);

  async function handleAction() {
    setIsBusy(true);
    await action?.onClick();
    onDismiss();
  }

  return (
    <div className={`toast toast-${type}${exiting ? " toast-exit" : ""}`}>
      {/* The ring of a rosette: closed when something worked, open when it did not. */}
      <svg className="toast-mark" viewBox="0 0 20 20" aria-hidden="true">
        <path d={type === "error" ? "M14 3.1a8 8 0 1 1-8 0" : "M10 2a8 8 0 1 1 0 16a8 8 0 1 1 0-16z"} />
      </svg>
      <span className="toast-message">{message}</span>
      {action && (
        <button className="button toast-action" onClick={handleAction} disabled={isBusy}>
          {action.label}
        </button>
      )}
      <button className="toast-close" aria-label="Dismiss" onClick={onDismiss}>
        &times;
      </button>
    </div>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within a ToastProvider");
  return ctx;
}
