import { type FormEvent, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ApiError, errorMessage, type FieldErrors } from './api.ts';

/** Charge une donnée au montage. `load` doit être stable (fonction de module ou useCallback). */
export function useResource<T>(load: () => Promise<T>) {
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({
    data: null,
    error: null,
    loading: true,
  });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    latest.current += 1;
    const request = latest.current;
    setState((current) => ({ ...current, loading: true }));
    const next = await load().then(
      (data) => ({ data, error: null }),
      (error: unknown) => ({ error: errorMessage(error) }),
    );
    // Une réponse dépassée par une demande plus récente est ignorée.
    if (request === latest.current) setState((current) => ({ ...current, ...next, loading: false }));
  }, [load]);

  useEffect(() => {
    void reload();
    return () => {
      latest.current += 1;
    };
  }, [reload]);

  const setData = useCallback((data: T) => setState({ data, error: null, loading: false }), []);
  return { ...state, reload, setData };
}

/** Envoi d'un formulaire : état d'attente, erreur générale et erreurs par champ. */
export function useSubmit(action: () => Promise<void>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<FieldErrors>({});

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    setFields({});
    try {
      await action();
    } catch (caught) {
      const fieldErrors = caught instanceof ApiError ? caught.fields : {};
      setFields(fieldErrors);
      // Le message n'est pas répété s'il est déjà affiché sous un champ.
      if (Object.keys(fieldErrors).length === 0) setError(errorMessage(caught));
    } finally {
      setPending(false);
    }
  };
  return { submit, pending, error, fields };
}

const subscribeOnline = (notify: () => void) => {
  window.addEventListener('online', notify);
  window.addEventListener('offline', notify);
  return () => {
    window.removeEventListener('online', notify);
    window.removeEventListener('offline', notify);
  };
};
export const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine);

export function useDocumentTitle(title: string, appName: string) {
  useEffect(() => {
    document.title = title ? `${title} · ${appName}` : appName;
  }, [title, appName]);
}
