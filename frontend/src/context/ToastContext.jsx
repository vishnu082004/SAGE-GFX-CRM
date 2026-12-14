import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

const ToastContext = createContext(null);
const DURATION = { success: 4000, info: 5000, error: 7000 };
const MAX_VISIBLE = 4;

/**
 * Short-lived confirmations ("Client saved."). Errors that belong to a form or
 * a page stay inline next to what failed; toasts are for outcomes of actions.
 * The region is aria-live so screen readers announce each message.
 */
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(1);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const show = useCallback(
    (type, message) => {
      if (!message) return;
      const id = nextId.current++;
      setToasts((list) =>
        [
          ...list.filter((t) => t.message !== message),
          { id, type, message },
        ].slice(-MAX_VISIBLE)
      );
      timers.current.set(
        id,
        setTimeout(() => dismiss(id), DURATION[type] || 4000)
      );
    },
    [dismiss]
  );

  const api = useMemo(
    () => ({
      success: (m) => show('success', m),
      error: (m) => show('error', m),
      info: (m) => show('info', m),
      dismiss,
    }),
    [show, dismiss]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        className="toast-region"
        aria-live="polite"
        aria-relevant="additions"
      >
        {toasts.map((t) => {
          const Icon =
            t.type === 'success'
              ? CheckCircle2
              : t.type === 'error'
                ? AlertCircle
                : Info;
          return (
            <div
              key={t.id}
              className={`toast toast-${t.type}`}
              role={t.type === 'error' ? 'alert' : 'status'}
            >
              <Icon size={18} className="toast-icon" aria-hidden="true" />
              <div className="toast-body">{t.message}</div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => dismiss(t.id)}
                aria-label="Dismiss notification"
              >
                <X size={15} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside a <ToastProvider>');
  return ctx;
}

/**
 * Drop-in for the pages' old `setNotice(message)` success banners: a message
 * shows a success toast, `null` does nothing.
 */
export function useNotice() {
  const toast = useToast();
  return useCallback(
    (message) => {
      if (message) toast.success(message);
    },
    [toast]
  );
}
