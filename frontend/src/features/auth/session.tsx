import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ApiError, api, setApiHandlers } from '../../lib/api.ts';

export type User = {
  id: string;
  username: string;
  displayName: string;
  role: 'user' | 'admin';
  active: boolean;
  mustChangePassword: boolean;
  createdAt: string;
  lastLoginAt: string | null;
};

type SessionState = { status: 'loading' | 'anonymous' | 'unavailable'; user: null } | { status: 'ready'; user: User };
type SessionContextValue = SessionState & {
  refresh: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export const useSession = () => {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession doit être utilisé dans SessionProvider.');
  return value;
};

/** Utilisateur connecté, pour les écrans placés derrière la garde d'authentification. */
export const useUser = () => {
  const { user } = useSession();
  if (!user) throw new Error('Écran affiché sans session.');
  return user;
};

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading', user: null });

  const refresh = useCallback(async () => {
    try {
      const { user } = await api.get<{ user: User }>('/auth/me');
      setState({ status: 'ready', user });
    } catch (error) {
      // Serveur injoignable ne veut pas dire déconnecté : la session est sans doute toujours valable.
      const anonymous = error instanceof ApiError && error.status === 401;
      setState({ status: anonymous ? 'anonymous' : 'unavailable', user: null });
    }
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const { user } = await api.post<{ user: User }>('/auth/login', { username, password });
    setState({ status: 'ready', user });
  }, []);

  const logout = useCallback(async () => {
    await api.post('/auth/logout');
    setState({ status: 'anonymous', user: null });
  }, []);

  useEffect(() => {
    setApiHandlers({ onUnauthenticated: () => setState({ status: 'anonymous', user: null }) });
    void refresh();
  }, [refresh]);

  const value = useMemo(() => ({ ...state, refresh, login, logout }), [state, refresh, login, logout]);
  return <SessionContext value={value}>{children}</SessionContext>;
}
