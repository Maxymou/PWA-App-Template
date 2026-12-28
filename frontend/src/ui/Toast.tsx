import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { errorMessage } from '../lib/api.ts';
import { IconButton } from './Button.tsx';

type Toast = { id: number; tone: 'success' | 'danger'; message: string };
type ToastApi = { success: (message: string) => void; error: (error: unknown) => void };

const ToastContext = createContext<ToastApi>({ success: () => {}, error: () => {} });
export const useToast = () => useContext(ToastContext);

const SUCCESS_DURATION_MS = 5000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);
  const push = useCallback(
    (tone: Toast['tone'], message: string) => {
      nextId.current += 1;
      const id = nextId.current;
      setToasts((current) => [...current.slice(-2), { id, tone, message }]);
      // Une erreur reste affichée jusqu'à sa fermeture : elle doit pouvoir être lue.
      if (tone === 'success') window.setTimeout(() => dismiss(id), SUCCESS_DURATION_MS);
    },
    [dismiss],
  );
  const value = useMemo(
    () => ({
      success: (message: string) => push('success', message),
      error: (error: unknown) => push('danger', errorMessage(error)),
    }),
    [push],
  );

  return (
    <ToastContext value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast toast-${toast.tone}`}>
            {toast.tone === 'success' ? <CircleCheck aria-hidden="true" /> : <CircleAlert aria-hidden="true" />}
            <p>{toast.message}</p>
            <IconButton label="Fermer la notification" onClick={() => dismiss(toast.id)}>
              <X />
            </IconButton>
          </div>
        ))}
      </div>
    </ToastContext>
  );
}
