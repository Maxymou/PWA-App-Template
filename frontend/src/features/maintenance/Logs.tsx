import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../lib/api.ts';
import { useSubmit } from '../../lib/hooks.ts';
import { Alert, Button, Card, Segmented, TextField } from '../../ui/index.ts';

type Service = 'backend' | 'frontend';
type LogLine = { time: string; level: string; text: string };

const SERVICES = [
  { value: 'backend', label: 'Backend' },
  { value: 'frontend', label: 'Frontend' },
] as const;

/** Le backend écrit du JSON, Nginx du texte : les deux sont ramenés à la même forme. */
export function parseLogLine(line: string): LogLine {
  try {
    const { time, level, message, ...details } = JSON.parse(line);
    if (typeof message !== 'string') throw new Error('Format inconnu');
    const extra = Object.entries(details)
      .filter(([key]) => key !== 'audit')
      .map(([key, value]) => `${key}=${typeof value === 'string' ? value : JSON.stringify(value)}`)
      .join(' ');
    return { time: String(time ?? ''), level: String(level ?? 'info'), text: `${message} ${extra}`.trim() };
  } catch {
    return { time: '', level: /\b(error|crit|emerg)\b/i.test(line) ? 'error' : 'info', text: line };
  }
}

export function Logs() {
  const [service, setService] = useState<Service>('backend');
  const [filter, setFilter] = useState('');
  const [lines, setLines] = useState<LogLine[] | null>(null);
  const { submit, pending, error } = useSubmit(async () => {
    const { output } = await api.get<{ output: string }>(`/admin/maintenance/logs?service=${service}&lines=300`);
    setLines(output.split('\n').filter(Boolean).map(parseLogLine));
  });
  const query = filter.trim().toLowerCase();
  const visible = lines?.filter((line) => `${line.level} ${line.text}`.toLowerCase().includes(query)) ?? [];

  return (
    <Card title="Journaux" description="300 dernières lignes. Les secrets connus sont masqués.">
      <form onSubmit={submit} className="log-toolbar">
        <Segmented
          label="Service"
          options={SERVICES}
          value={service}
          onChange={(next) => {
            setService(next);
            setLines(null);
          }}
        />
        <TextField label="Filtrer" type="search" value={filter} onChange={(event) => setFilter(event.target.value)} />
        <Button type="submit" icon={<RefreshCw />} pending={pending}>
          {lines ? 'Actualiser' : 'Afficher'}
        </Button>
      </form>
      {error && <Alert>{error}</Alert>}
      {lines && (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: zone défilante, à rendre accessible au clavier.
        <section className="console logs" tabIndex={0} aria-label="Lignes du journal">
          {visible.length === 0 && <p>{query ? 'Aucune ligne ne correspond au filtre.' : 'Le journal est vide.'}</p>}
          {visible.map((line, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: liste remplacée en bloc, des lignes peuvent être identiques.
            <p key={index} className={`log-${line.level}`}>
              {line.time && <time dateTime={line.time}>{line.time.slice(11, 19)}</time>}
              {(line.level === 'error' || line.level === 'warn') && (
                <b>{line.level === 'error' ? 'Erreur' : 'Alerte'}</b>
              )}
              {line.text}
            </p>
          ))}
        </section>
      )}
    </Card>
  );
}
