import { useRegisterSW } from 'virtual:pwa-register/react';
import { RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '../../ui/index.ts';

const CHECK_INTERVAL_MS = 30 * 60 * 1000;

/** Enregistre le service worker et propose la nouvelle version, sans jamais recharger d'office. */
export function UpdatePrompt() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({ onRegisteredSW: (_url, registered) => setRegistration(registered) });

  useEffect(() => {
    if (!registration) return;
    const check = () => {
      // Une PWA mobile reste ouverte des jours : on vérifie aussi à chaque retour au premier plan.
      if (document.visibilityState === 'visible' && navigator.onLine) registration.update().catch(() => {});
    };
    const timer = window.setInterval(check, CHECK_INTERVAL_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [registration]);

  if (!needRefresh) return null;
  return (
    <div className="update-prompt" role="status">
      <RefreshCw aria-hidden="true" />
      <p>
        <strong>Nouvelle version disponible</strong>
        <span>Terminez votre saisie, puis actualisez.</span>
      </p>
      <Button variant="ghost" size="sm" onClick={() => setNeedRefresh(false)}>
        Plus tard
      </Button>
      <Button variant="primary" size="sm" onClick={() => updateServiceWorker(true)}>
        Actualiser
      </Button>
    </div>
  );
}
