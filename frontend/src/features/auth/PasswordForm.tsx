import { useState } from 'react';
import { ApiError, api } from '../../lib/api.ts';
import { useSubmit } from '../../lib/hooks.ts';
import { Alert, Button, PasswordField } from '../../ui/index.ts';

export const PASSWORD_HINT = '12 caractères minimum. Une phrase de plusieurs mots est facile à retenir.';

export function PasswordForm({ onDone }: { onDone: () => void | Promise<void> }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const { submit, pending, error, fields } = useSubmit(async () => {
    if (newPassword !== confirmation) {
      const message = 'Les deux mots de passe sont différents.';
      throw new ApiError(400, 'VALIDATION_ERROR', message, { confirmation: message });
    }
    await api.post('/auth/password', { currentPassword, newPassword });
    setCurrentPassword('');
    setNewPassword('');
    setConfirmation('');
    await onDone();
  });

  return (
    <form onSubmit={submit} className="form">
      {error && <Alert>{error}</Alert>}
      <PasswordField
        label="Mot de passe actuel"
        autoComplete="current-password"
        value={currentPassword}
        onChange={(event) => setCurrentPassword(event.target.value)}
        error={fields.currentPassword}
        required
      />
      <PasswordField
        label="Nouveau mot de passe"
        autoComplete="new-password"
        value={newPassword}
        onChange={(event) => setNewPassword(event.target.value)}
        hint={PASSWORD_HINT}
        error={fields.newPassword}
        required
      />
      <PasswordField
        label="Confirmez le nouveau mot de passe"
        autoComplete="new-password"
        value={confirmation}
        onChange={(event) => setConfirmation(event.target.value)}
        error={fields.confirmation}
        required
      />
      <div className="form-actions">
        <Button type="submit" variant="primary" pending={pending}>
          Changer le mot de passe
        </Button>
      </div>
    </form>
  );
}
