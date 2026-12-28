import { Database, HardDrive, type LucideIcon, MonitorSmartphone, RefreshCw, Server } from 'lucide-react';
import type { ReactNode } from 'react';
import { api } from '../../lib/api.ts';
import { formatBytes, formatDate, formatDuration } from '../../lib/format.ts';
import { useOnline, useResource } from '../../lib/hooks.ts';
import { Alert, Badge, Button, Card, Details, Page, Resource, type Tone } from '../../ui/index.ts';
import { isStandalone } from '../pwa/platform.ts';
import { Logs } from './Logs.tsx';
import { Operations } from './Operations.tsx';
import type { Container, LastUpdate, SystemStatus } from './types.ts';

const loadStatus = () => api.get<SystemStatus>('/admin/maintenance/status');

type HealthProps = { icon: LucideIcon; title: string; tone: Tone; state: string; children: ReactNode };
const Health = ({ icon: Icon, title, tone, state, children }: HealthProps) => (
  <li>
    <header>
      <Icon aria-hidden="true" />
      <h3>{title}</h3>
      <Badge tone={tone}>{state}</Badge>
    </header>
    <p>{children}</p>
  </li>
);

const containerState = ({ state, health }: Container): [Tone, string] => {
  if (state !== 'running') return ['danger', 'Arrêté'];
  if (health === 'healthy') return ['success', 'Sain'];
  if (health === 'starting') return ['warning', 'Démarrage'];
  return health === 'unhealthy' ? ['danger', 'En échec'] : ['neutral', 'Actif'];
};

const UPDATE_STATES: Record<LastUpdate['state'], [Tone, string]> = {
  running: ['accent', 'En cours'],
  success: ['success', 'Réussie'],
  failed: ['danger', 'Échec'],
  'rolled-back': ['warning', 'Annulée, version précédente rétablie'],
};

const HOST_STATES = {
  ok: ['success', 'Connectée', 'Mises à jour, redémarrage, sauvegarde et journaux disponibles.'],
  disabled: ['neutral', 'Désactivée', 'Installation standard : la maintenance se fait sur le serveur.'],
  unreachable: ['danger', 'Injoignable', 'Le service ne répond pas sur le serveur.'],
} as const;

function HealthOverview({ status }: { status: SystemStatus }) {
  const online = useOnline();
  const { backend, database, host } = status;
  const sameVersion = backend.revision === __APP_REVISION__;
  const [hostTone, hostState, hostText] = HOST_STATES[host.state];
  return (
    <ul className="health-grid" aria-label="État des services">
      <Health
        icon={MonitorSmartphone}
        title="Application"
        tone={!online ? 'danger' : sameVersion ? 'success' : 'warning'}
        state={!online ? 'Hors ligne' : sameVersion ? 'À jour' : 'À actualiser'}
      >
        {sameVersion ? `Version ${__APP_VERSION__}` : 'Cette page est plus ancienne que le serveur. Rechargez-la.'}
      </Health>
      <Health icon={Server} title="Backend" tone="success" state="En ligne">
        Actif depuis {formatDuration(backend.uptimeSeconds)}, {formatBytes(backend.memoryBytes)} de mémoire
      </Health>
      <Health icon={Database} title="Base de données" tone="success" state="En ligne">
        {formatBytes(database.sizeBytes)}, {database.users} compte(s), {database.sessions} session(s)
      </Health>
      <Health icon={HardDrive} title="Host API" tone={hostTone} state={hostState}>
        {hostText}
      </Health>
    </ul>
  );
}

function HostPanel({ host, onFinished }: { host: SystemStatus['host']; onFinished: () => void }) {
  if (host.state === 'disabled') {
    return (
      <Card title="Maintenance">
        <p>
          La maintenance depuis cette page demande la Host API, un service facultatif du serveur. Sans elle, utilisez
          les scripts <code>update.sh</code> et <code>backup.sh</code>.
        </p>
      </Card>
    );
  }
  if (host.state === 'unreachable') {
    return (
      <Alert>
        <p>{host.error}</p>
      </Alert>
    );
  }
  const { containers, lastUpdate } = host.details;
  return (
    <>
      <Card title="Services">
        <ul className="row-list">
          {containers.map((container) => {
            const [tone, label] = containerState(container);
            return (
              <li key={container.service}>
                <Server aria-hidden="true" />
                <div>
                  <strong>{container.service}</strong>
                  <span>{container.status}</span>
                </div>
                <Badge tone={tone}>{label}</Badge>
              </li>
            );
          })}
        </ul>
        {lastUpdate && (
          <Details
            items={[
              [
                'Dernière mise à jour',
                <Badge key="state" tone={UPDATE_STATES[lastUpdate.state][0]}>
                  {UPDATE_STATES[lastUpdate.state][1]}
                </Badge>,
              ],
              ['Date', formatDate(lastUpdate.updatedAt)],
              ['Résultat', lastUpdate.message],
            ]}
          />
        )}
      </Card>
      <Operations onFinished={onFinished} />
      <Logs />
    </>
  );
}

export default function SystemPage() {
  const status = useResource(loadStatus);
  return (
    <Page
      title="Système"
      description="État de l'installation et opérations de maintenance."
      actions={
        <Button icon={<RefreshCw />} pending={status.loading && status.data !== null} onClick={status.reload}>
          Actualiser
        </Button>
      }
    >
      <Resource resource={status} rows={6}>
        {(data) => (
          <>
            <HealthOverview status={data} />
            <HostPanel host={data.host} onFinished={status.reload} />
            <Card title="Informations techniques">
              <Details
                items={[
                  ['Version', data.backend.version],
                  ['Révision serveur', <code key="server">{data.backend.revision.slice(0, 12)}</code>],
                  ['Révision application', <code key="client">{__APP_REVISION__.slice(0, 12)}</code>],
                  ['Environnement', data.backend.environment],
                  ['Node.js', data.backend.nodeVersion],
                  ['Affichage', isStandalone() ? 'Application installée' : 'Navigateur'],
                  ['Service worker', navigator.serviceWorker?.controller ? 'Actif' : 'Inactif'],
                  ['Fenêtre', `${window.innerWidth} × ${window.innerHeight}`],
                ]}
              />
            </Card>
          </>
        )}
      </Resource>
    </Page>
  );
}
