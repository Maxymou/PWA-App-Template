import { useEffect, useRef, useState } from 'react';
import { api, setApiHandlers } from '../../lib/api.ts';
import { useSubmit } from '../../lib/hooks.ts';
import { Alert, Button, Dialog, PasswordField } from '../../ui/index.ts';

/**
 * Répond aux erreurs ELEVATION_REQUIRED de l'API : demande le mot de passe, puis le client
 * rejoue la requête. Les pages n'ont rien à prévoir.
 */
export function ElevationPrompt() {
  const [open, setOpen] = useState(false);
  const waiting = useRef<Array<(confirmed: boolean) => void>>([]);

  const settle = (confirmed: boolean) => {
    setOpen(false);
    for (const resolve of waiting.current.splice(0)) resolve(confirmed);
  };

  useEffect(() => {
    setApiHandlers({
      onElevationRequired: () =>
        new Promise((resolve) => {
          waiting.current.push(resolve);
          setOpen(true);
        }),
    });
  }, []);

  return open ? <ElevationDialog onDone={() => settle(true)} onClose={() => settle(false)} /> : null;
}

function ElevationDialog({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const [password, setPassword] = useState('');
  const { submit, pending, error, fields } = useSubmit(async () => {
    await api.post('/auth/elevate', { password });
    onDone();
  });

  return (
    <Dialog title="Confirmez votre identité" onClose={onClose}>
      <form onSubmit={submit} className="form">
        <p className="dialog-text">Cette action est sensible. Votre confirmation reste valable 10 minutes.</p>
        {error && <Alert>{error}</Alert>}
        <PasswordField
          label="Votre mot de passe"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={fields.password}
          required
        />
        <footer>
          <Button onClick={onClose}>Annuler</Button>
          <Button type="submit" variant="primary" pending={pending}>
            Confirmer
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}
