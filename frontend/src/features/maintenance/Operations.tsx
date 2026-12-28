import { Archive, Download, RotateCw, Search } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '../../lib/api.ts';
import { formatRelative } from '../../lib/format.ts';
import { Badge, Button, Card, Spinner, useConfirm, useToast } from '../../ui/index.ts';
import type { Action, Operation } from './types.ts';

const POLL_MS = 2000;

const ACTIONS = [
  {
    action: 'check',
    label: 'Rechercher une mise à jour',
    description: 'Compare la version installée à la dernière publiée. Ne modifie rien.',
    button: 'Rechercher',
    icon: Search,
  },
  {
    action: 'backup',
    label: 'Sauvegarder les données',
    description: 'Crée une archive de la base et des images sur le serveur.',
    button: 'Sauvegarder',
    icon: Archive,
  },
  {
    action: 'update',
    label: "Mettre à jour l'application",
    description: 'Sauvegarde, installe, vérifie, puis revient en arrière en cas d’échec.',
    button: 'Mettre à jour',
    icon: Download,
    confirm: "L'application sera indisponible quelques instants. Une sauvegarde est faite avant l'installation.",
  },
  {
    action: 'restart',
    label: 'Redémarrer les services',
    description: 'Interrompt brièvement tous les utilisateurs connectés.',
    button: 'Redémarrer',
    icon: RotateCw,
    confirm: 'Tous les utilisateurs perdront la connexion pendant quelques secondes.',
  },
] as const;

const TITLES: Record<Action, string> = {
  check: 'Recherche de mise à jour',
  update: 'Mise à jour',
  restart: 'Redémarrage',
  backup: 'Sauvegarde',
};
const STATES = {
  running: { tone: 'accent', label: 'En cours' },
  succeeded: { tone: 'success', label: 'Terminée' },
  failed: { tone: 'danger', label: 'Échec' },
} as const;

export function Operations({ onFinished }: { onFinished: () => void }) {
  const [operation, setOperation] = useState<Operation | null>(null);
  const [starting, setStarting] = useState<Action | null>(null);
  const [serverDown, setServerDown] = useState(false);
  const confirm = useConfirm();
  const toast = useToast();
  const running = operation?.state === 'running';

  const poll = useCallback(async () => {
    try {
      const payload = await api.get<{ operation: Operation | null }>('/admin/maintenance/operation');
      setServerDown(false);
      setOperation(payload.operation);
      return payload.operation;
    } catch (error) {
      // Coupure attendue pendant un redémarrage : l'état revient avec le serveur.
      if (!(error instanceof ApiError) || !error.isUnavailable) throw error;
      setServerDown(true);
      return undefined;
    }
  }, []);

  useEffect(() => {
    // Retrouve une opération lancée avant un rechargement ou depuis un autre appareil.
    poll().catch(() => {});
  }, [poll]);

  useEffect(() => {
    if (!running) return;
    let timer = 0;
    let stopped = false;
    const tick = async () => {
      const current = await poll().catch(() => undefined);
      if (stopped) return;
      if (current && current.state !== 'running') onFinished();
      else timer = window.setTimeout(tick, POLL_MS);
    };
    timer = window.setTimeout(tick, POLL_MS);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [running, poll, onFinished]);

  const start = async (item: (typeof ACTIONS)[number]) => {
    if (
      'confirm' in item &&
      !(await confirm({ title: `${item.label} ?`, message: item.confirm, confirmLabel: item.button }))
    ) {
      return;
    }
    setStarting(item.action);
    try {
      const payload = await api.post<{ operation: Operation }>(`/admin/maintenance/${item.action}`);
      setOperation(payload.operation);
    } catch (error) {
      toast.error(error);
    } finally {
      setStarting(null);
    }
  };

  return (
    <Card title="Maintenance" description="Une seule opération à la fois.">
      <ul className="row-list">
        {ACTIONS.map((item) => (
          <li key={item.action}>
            <item.icon aria-hidden="true" />
            <div>
              <strong>{item.label}</strong>
              <span>{item.description}</span>
            </div>
            <Button
              size="sm"
              aria-label={item.label}
              disabled={running || starting !== null}
              pending={starting === item.action}
              onClick={() => start(item)}
            >
              {item.button}
            </Button>
          </li>
        ))}
      </ul>

      {operation && (
        <section className="operation" aria-label="Dernière opération">
          <div className="operation-state" role="status">
            {running && <Spinner />}
            <strong>{TITLES[operation.action]}</strong>
            <Badge tone={STATES[operation.state].tone}>{STATES[operation.state].label}</Badge>
            <span>{formatRelative(operation.finishedAt ?? operation.startedAt)}</span>
          </div>
          {serverDown && <p>Le serveur redémarre. Cette page se reconnectera toute seule.</p>}
          {operation.output && (
            <details open={operation.state !== 'succeeded' || operation.action === 'check'}>
              <summary>Détail de l'opération</summary>
              {/* biome-ignore lint/a11y/noNoninteractiveTabindex: zone défilante, à rendre accessible au clavier. */}
              <pre className="console" tabIndex={0}>
                {operation.output}
              </pre>
            </details>
          )}
        </section>
      )}
    </Card>
  );
}
