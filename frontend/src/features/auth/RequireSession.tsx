import { CloudOff } from 'lucide-react';
import { type ReactNode, useEffect } from 'react';
import { Navigate, useLocation } from 'react-router';
import { Button, EmptyState, LoadingScreen, useToast } from '../../ui/index.ts';
import { AuthLayout } from './AuthLayout.tsx';
import { PasswordForm } from './PasswordForm.tsx';
import { useSession } from './session.tsx';

/** Confort d'affichage uniquement : les droits sont toujours vérifiés par l'API. */
export function RequireSession({ children }: { children: ReactNode }) {
  const { status, user, refresh, logout } = useSession();
  const location = useLocation();
  const toast = useToast();

  if (status === 'loading') return <LoadingScreen />;
  if (status === 'unavailable') return <UnavailableScreen onRetry={refresh} />;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  if (user.mustChangePassword) {
    return (
      <AuthLayout title="Choisissez votre mot de passe">
        <p className="auth-intro">
          Votre mot de passe actuel est temporaire. Remplacez-le pour accéder à l'application.
        </p>
        <PasswordForm onDone={refresh} />
        <Button variant="ghost" onClick={() => logout().catch(toast.error)}>
          Se déconnecter
        </Button>
      </AuthLayout>
    );
  }
  return children;
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  return useSession().user?.role === 'admin' ? children : <Navigate to="/" replace />;
}

function UnavailableScreen({ onRetry }: { onRetry: () => Promise<void> }) {
  useEffect(() => {
    // Reprise automatique au retour du réseau ou du serveur.
    const retry = () => void onRetry();
    const timer = window.setInterval(retry, 15_000);
    window.addEventListener('online', retry);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', retry);
    };
  }, [onRetry]);

  return (
    <main className="full-screen">
      <EmptyState
        icon={CloudOff}
        title={navigator.onLine ? 'Le serveur ne répond pas' : 'Vous êtes hors connexion'}
        action={
          <Button variant="primary" onClick={onRetry}>
            Réessayer
          </Button>
        }
      >
        Vos données restent sur le serveur. L'application s'ouvrira dès que la connexion sera rétablie.
      </EmptyState>
    </main>
  );
}
