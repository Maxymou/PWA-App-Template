import { KeyRound, Pencil, Trash2, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../lib/api.ts';
import { formatDate } from '../../lib/format.ts';
import { useResource, useSubmit } from '../../lib/hooks.ts';
import {
  Alert,
  Badge,
  Button,
  Card,
  Dialog,
  IconButton,
  Page,
  PasswordField,
  Resource,
  SelectField,
  TextField,
  useConfirm,
  useToast,
} from '../../ui/index.ts';
import { PASSWORD_HINT } from '../auth/PasswordForm.tsx';
import { type User, useSession, useUser } from '../auth/session.tsx';

const loadUsers = () => api.get<{ users: User[] }>('/admin/users').then(({ users }) => users);

type FormProps = { onClose: () => void; onSaved: (message: string) => void };

function UserDialog({ user, onClose, onSaved }: FormProps & { user: User | null }) {
  const isSelf = useUser().id === user?.id;
  const [username, setUsername] = useState(user?.username ?? '');
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [role, setRole] = useState(user?.role ?? 'user');
  const [active, setActive] = useState(user?.active ?? true);
  const [password, setPassword] = useState('');
  const { submit, pending, error, fields } = useSubmit(async () => {
    if (user) await api.patch(`/admin/users/${user.id}`, { username, displayName, role, active });
    else await api.post('/admin/users', { username, displayName, role, password });
    onSaved(user ? 'Utilisateur modifié.' : 'Utilisateur créé.');
  });

  return (
    <Dialog title={user ? `Modifier ${user.username}` : 'Nouvel utilisateur'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        {error && <Alert>{error}</Alert>}
        <TextField
          label="Identifiant"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          error={fields.username}
          required
        />
        <TextField
          label="Nom affiché"
          autoComplete="off"
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          error={fields.displayName}
          maxLength={80}
        />
        {!user && (
          <PasswordField
            label="Mot de passe temporaire"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            hint={`${PASSWORD_HINT} Il devra être changé à la première connexion.`}
            error={fields.password}
            required
          />
        )}
        <SelectField
          label="Rôle"
          value={role}
          onChange={(event) => setRole(event.target.value as User['role'])}
          error={fields.role}
        >
          <option value="user">Utilisateur</option>
          <option value="admin">Administrateur</option>
        </SelectField>
        {user && !isSelf && (
          <label className="checkbox">
            <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
            <span>
              Compte actif
              <small>Un compte désactivé est déconnecté de tous ses appareils.</small>
            </span>
          </label>
        )}
        <footer>
          <Button onClick={onClose}>Annuler</Button>
          <Button type="submit" variant="primary" pending={pending}>
            {user ? 'Enregistrer' : "Créer l'utilisateur"}
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}

function ResetPasswordDialog({ user, onClose, onSaved }: FormProps & { user: User }) {
  const [password, setPassword] = useState('');
  const { submit, pending, error, fields } = useSubmit(async () => {
    await api.post(`/admin/users/${user.id}/reset-password`, { password });
    onSaved('Mot de passe réinitialisé.');
  });
  return (
    <Dialog title={`Réinitialiser le mot de passe de ${user.username}`} onClose={onClose}>
      <form onSubmit={submit} className="form">
        {error && <Alert>{error}</Alert>}
        <PasswordField
          label="Mot de passe temporaire"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          hint={`${PASSWORD_HINT} Il devra être changé à la prochaine connexion.`}
          error={fields.password}
          required
        />
        <footer>
          <Button onClick={onClose}>Annuler</Button>
          <Button type="submit" variant="primary" pending={pending}>
            Réinitialiser
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}

export default function UsersPage() {
  const me = useUser();
  const { refresh } = useSession();
  const users = useResource(loadUsers);
  const confirm = useConfirm();
  const toast = useToast();
  const [dialog, setDialog] = useState<{ kind: 'edit' | 'reset'; user: User } | { kind: 'create' } | null>(null);

  const close = () => setDialog(null);
  const saved = (message: string) => {
    const editedSelf = dialog && 'user' in dialog && dialog.user.id === me.id;
    close();
    toast.success(message);
    // Modifier son propre compte peut changer son nom, ses droits ou fermer sa session.
    void (editedSelf ? refresh() : users.reload());
    if (editedSelf) void users.reload();
  };

  const remove = async (user: User) => {
    const accepted = await confirm({
      title: `Supprimer ${user.username} ?`,
      message: 'Le compte et toutes ses données seront définitivement supprimés.',
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!accepted) return;
    try {
      await api.delete(`/admin/users/${user.id}`);
      toast.success('Utilisateur supprimé.');
      await users.reload();
    } catch (error) {
      toast.error(error);
    }
  };

  return (
    <Page
      title="Utilisateurs"
      actions={
        <Button variant="primary" icon={<UserPlus />} onClick={() => setDialog({ kind: 'create' })}>
          Nouvel utilisateur
        </Button>
      }
    >
      <Resource resource={users}>
        {(items) => (
          <Card className="card-flush">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Utilisateur</th>
                  <th scope="col">Rôle</th>
                  <th scope="col">État</th>
                  <th scope="col">Dernière connexion</th>
                  <th scope="col">
                    <span className="visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((user) => (
                  <tr key={user.id}>
                    <th scope="row">
                      {user.displayName || user.username}
                      <span>{user.username}</span>
                    </th>
                    <td data-label="Rôle">
                      <Badge tone={user.role === 'admin' ? 'accent' : 'neutral'}>
                        {user.role === 'admin' ? 'Administrateur' : 'Utilisateur'}
                      </Badge>
                    </td>
                    <td data-label="État">
                      {!user.active ? (
                        <Badge>Désactivé</Badge>
                      ) : user.mustChangePassword ? (
                        <Badge tone="warning">Mot de passe temporaire</Badge>
                      ) : (
                        <Badge tone="success">Actif</Badge>
                      )}
                    </td>
                    <td data-label="Dernière connexion">{formatDate(user.lastLoginAt)}</td>
                    <td className="table-actions">
                      <IconButton label={`Modifier ${user.username}`} onClick={() => setDialog({ kind: 'edit', user })}>
                        <Pencil />
                      </IconButton>
                      {user.id !== me.id && (
                        <>
                          <IconButton
                            label={`Réinitialiser le mot de passe de ${user.username}`}
                            onClick={() => setDialog({ kind: 'reset', user })}
                          >
                            <KeyRound />
                          </IconButton>
                          <IconButton label={`Supprimer ${user.username}`} onClick={() => remove(user)}>
                            <Trash2 />
                          </IconButton>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </Resource>
      {dialog?.kind === 'reset' && <ResetPasswordDialog user={dialog.user} onClose={close} onSaved={saved} />}
      {(dialog?.kind === 'create' || dialog?.kind === 'edit') && (
        <UserDialog user={dialog.kind === 'edit' ? dialog.user : null} onClose={close} onSaved={saved} />
      )}
    </Page>
  );
}
