import { Download, Laptop, Monitor, Moon, Smartphone, Sun } from 'lucide-react';
import { useIdentity } from '../../app/identity.tsx';
import { api } from '../../lib/api.ts';
import { formatRelative } from '../../lib/format.ts';
import { useResource } from '../../lib/hooks.ts';
import { Badge, Button, Card, Details, Page, Resource, Segmented, useToast } from '../../ui/index.ts';
import { PasswordForm } from '../auth/PasswordForm.tsx';
import { useSession, useUser } from '../auth/session.tsx';
import { isIos, isStandalone, useInstallPrompt } from '../pwa/platform.ts';

type Session = { id: string; current: boolean; userAgent: string; ip: string; createdAt: string; lastSeenAt: string };

const loadSessions = () => api.get<{ sessions: Session[] }>('/auth/sessions').then(({ sessions }) => sessions);

const THEMES = [
  { value: 'system', label: 'Système', icon: <Monitor aria-hidden="true" /> },
  { value: 'light', label: 'Clair', icon: <Sun aria-hidden="true" /> },
  { value: 'dark', label: 'Sombre', icon: <Moon aria-hidden="true" /> },
] as const;

/** Description approximative, suffisante pour reconnaître son propre appareil. */
function describeDevice(userAgent: string) {
  const find = (patterns: Array<[RegExp, string]>, fallback: string) =>
    patterns.find(([pattern]) => pattern.test(userAgent))?.[1] ?? fallback;
  const browser = find(
    [
      [/Edg\//, 'Edge'],
      [/Firefox\/|FxiOS/, 'Firefox'],
      [/Chrome\/|CriOS/, 'Chrome'],
      [/Safari\//, 'Safari'],
    ],
    'Navigateur inconnu',
  );
  const system = find(
    [
      [/iPhone/, 'iPhone'],
      [/iPad/, 'iPad'],
      [/Android/, 'Android'],
      [/Windows/, 'Windows'],
      [/Mac OS/, 'Mac'],
      [/Linux/, 'Linux'],
    ],
    'appareil inconnu',
  );
  return `${browser} sur ${system}`;
}

function InstallCard() {
  const prompt = useInstallPrompt();
  if (isStandalone() || (!prompt && !isIos())) return null;
  return (
    <Card
      title="Installer l'application"
      description="Ouvrez-la depuis votre écran d'accueil, sans barre de navigateur."
    >
      {prompt ? (
        <Button icon={<Download />} onClick={() => prompt.prompt()}>
          Installer
        </Button>
      ) : (
        <p>
          Dans Safari, touchez <strong>Partager</strong>, puis <strong>Sur l'écran d'accueil</strong>.
        </p>
      )}
    </Card>
  );
}

export default function SettingsPage() {
  const user = useUser();
  const { logout } = useSession();
  const { theme, setTheme } = useIdentity();
  const sessions = useResource(loadSessions);
  const toast = useToast();

  const revoke = async (session: Session) => {
    try {
      await api.delete(`/auth/sessions/${session.id}`);
      toast.success('Appareil déconnecté.');
      await sessions.reload();
    } catch (error) {
      toast.error(error);
    }
  };

  return (
    <Page title="Paramètres" narrow>
      <Card title="Compte" actions={<Button onClick={() => logout().catch(toast.error)}>Se déconnecter</Button>}>
        <Details
          items={[
            ['Nom', user.displayName],
            ['Identifiant', user.username],
            ['Rôle', user.role === 'admin' ? 'Administrateur' : 'Utilisateur'],
          ]}
        />
      </Card>

      <Card title="Apparence" description="Ce choix est propre à cet appareil.">
        <Segmented label="Thème" options={THEMES} value={theme} onChange={setTheme} />
      </Card>

      <InstallCard />

      <Card title="Mot de passe" description="Le changement déconnecte vos autres appareils.">
        <PasswordForm
          onDone={() => {
            toast.success('Mot de passe modifié.');
            return sessions.reload();
          }}
        />
      </Card>

      <Card title="Appareils connectés">
        <Resource resource={sessions}>
          {(items) => (
            <ul className="row-list">
              {items.map((session) => (
                <li key={session.id}>
                  {/iPhone|Android/.test(session.userAgent) ? (
                    <Smartphone aria-hidden="true" />
                  ) : (
                    <Laptop aria-hidden="true" />
                  )}
                  <div>
                    <strong>{describeDevice(session.userAgent)}</strong>
                    <span>
                      {session.ip} · actif {formatRelative(session.lastSeenAt)}
                    </span>
                  </div>
                  {session.current ? (
                    <Badge tone="success">Cet appareil</Badge>
                  ) : (
                    <Button size="sm" onClick={() => revoke(session)}>
                      Déconnecter
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Resource>
      </Card>
    </Page>
  );
}
