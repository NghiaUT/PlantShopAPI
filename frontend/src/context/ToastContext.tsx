import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info';

export interface ToastInput {
  type: ToastType;
  title: string;
  description?: string;
  toastId?: string;
  autoClose?: boolean | number;
  actionLabel?: string;
  onClose?: () => void;
}

interface ToastRecord extends ToastInput {
  id: number;
}

interface ToastContextValue {
  showToast: (toast: ToastInput) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

let nextToastId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const toastsRef = useRef<ToastRecord[]>([]);
  const timersRef = useRef<Map<number, number>>(new Map());

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  const dismissToast = useCallback((id: number) => {
    const timerId = timersRef.current.get(id);
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
      timersRef.current.delete(id);
    }

    const target = toastsRef.current.find((item) => item.id === id);
    const next = toastsRef.current.filter((item) => item.id !== id);
    toastsRef.current = next;
    setToasts(next);

    if (target?.onClose) {
      target.onClose();
    }
  }, []);

  const showToast = useCallback(
    (toast: ToastInput) => {
      if (toast.toastId && toastsRef.current.some((item) => item.toastId === toast.toastId)) {
        return;
      }

      const id = nextToastId++;
      const next = [...toastsRef.current.slice(-4), { ...toast, id }];
      toastsRef.current = next;
      setToasts(next);

      if (toast.autoClose !== false) {
        const delay = typeof toast.autoClose === 'number' ? toast.autoClose : 4500;
        const timerId = window.setTimeout(() => {
          dismissToast(id);
        }, delay);
        timersRef.current.set(id, timerId);
      }
    },
    [dismissToast],
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 top-4 z-50 flex w-full max-w-sm flex-col gap-2.5"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-start gap-3 rounded-xl border border-border-warm bg-white p-3.5 shadow-lg transition-all"
          >
            <div className="mt-0.5 shrink-0">
              {toast.type === 'success' && <CheckCircle2 className="h-5 w-5 text-forest-700" />}
              {toast.type === 'error' && <AlertCircle className="h-5 w-5 text-red-600" />}
              {toast.type === 'info' && <Info className="h-5 w-5 text-amber-600" />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-stone-900">{toast.title}</p>
              {toast.description && (
                <p className="mt-0.5 text-xs leading-relaxed text-stone-600">{toast.description}</p>
              )}
              {toast.autoClose === false && toast.actionLabel && (
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  className="mt-2 inline-flex items-center rounded-lg bg-forest-900 px-3 py-1 text-xs font-medium text-white hover:bg-forest-800"
                >
                  {toast.actionLabel}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Đóng thông báo"
              className="rounded-md p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
}
