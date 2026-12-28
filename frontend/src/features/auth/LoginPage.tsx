import { useState } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useIdentity } from '../../app/identity.tsx';
import { useSubmit } from '../../lib/hooks.ts';
import { Alert, Button, LoadingScreen, PasswordField, TextField } from '../../ui/index.ts';
import { AuthLayout } from './AuthLayout.tsx';
import { useSession } from './session.tsx';

export function LoginPage() {
  const { status, login } = useSession();
  const { identity } = useIdentity();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const { submit, pending, error, fields } = useSubmit(() => login(username, password));

  if (status === 'loading') return <LoadingScreen />;
  // Destination transmise par la garde de route : toujours un chemin interne.
  if (status !== 'anonymous') return <Navigate to={location.state?.from ?? '/'} replace />;

  return (
    <AuthLayout title={`Connexion à ${identity.name}`}>
      <form onSubmit={submit} className="form">
        {error && <Alert>{error}</Alert>}
        <TextField
          label="Identifiant"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          error={fields.username}
          required
        />
        <PasswordField
          label="Mot de passe"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={fields.password}
          required
        />
        <Button type="submit" variant="primary" pending={pending}>
          Se connecter
        </Button>
      </form>
      <p className="auth-help">
        Mot de passe oublié ? Demandez à un administrateur de le réinitialiser
        {identity.supportEmail ? (
          <>
            {' : '}
            <a href={`mailto:${identity.supportEmail}`}>{identity.supportEmail}</a>
          </>
        ) : (
          '.'
        )}
      </p>
    </AuthLayout>
  );
}
