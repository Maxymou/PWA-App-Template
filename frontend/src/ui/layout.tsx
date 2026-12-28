import { CircleAlert, type LucideIcon } from 'lucide-react';
import { type ReactNode, useId } from 'react';
import { useIdentity } from '../app/identity.tsx';
import { useDocumentTitle } from '../lib/hooks.ts';
import { Button } from './Button.tsx';

type PageProps = { title: string; description?: ReactNode; actions?: ReactNode; narrow?: boolean; children: ReactNode };

/** Cadre commun des pages : titre de l'onglet, titre visible, actions et largeur. */
export function Page({ title, description, actions, narrow = false, children }: PageProps) {
  const { identity } = useIdentity();
  useDocumentTitle(title, identity.name);
  return (
    <div className={narrow ? 'page page-narrow' : 'page'}>
      <header className="page-header">
        <div>
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </div>
        {actions && <div className="page-actions">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

type CardProps = {
  title?: string;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
};

export function Card({ title, description, actions, className = '', children }: CardProps) {
  const titleId = useId();
  return (
    <section className={`card ${className}`.trim()} aria-labelledby={title ? titleId : undefined}>
      {title && (
        <header className="card-header">
          <div>
            <h2 id={titleId}>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'accent';

export const Badge = ({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) => (
  <span className={`badge badge-${tone}`}>{children}</span>
);

export const Alert = ({ tone = 'danger', children }: { tone?: Tone; children: ReactNode }) => (
  <div className={`alert alert-${tone}`} role={tone === 'danger' ? 'alert' : undefined}>
    <CircleAlert aria-hidden="true" />
    <div>{children}</div>
  </div>
);

export const Details = ({ items }: { items: Array<[label: string, value: ReactNode]> }) => (
  <dl className="details">
    {items.map(([label, value]) => (
      <div key={label}>
        <dt>{label}</dt>
        <dd>{value || '—'}</dd>
      </div>
    ))}
  </dl>
);

type EmptyStateProps = { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode };

export const EmptyState = ({ icon: Icon, title, children, action }: EmptyStateProps) => (
  <div className="empty-state">
    <Icon aria-hidden="true" />
    <h2>{title}</h2>
    {children && <p>{children}</p>}
    {action}
  </div>
);

export const Skeleton = ({ rows = 3 }: { rows?: number }) => (
  <div className="skeleton" role="status" aria-label="Chargement">
    {Array.from({ length: rows }, (_, index) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: lignes décoratives sans identité ni état.
      <span key={index} />
    ))}
  </div>
);

type ResourceProps<T> = {
  resource: { data: T | null; error: string | null; reload: () => Promise<void> };
  rows?: number;
  children: (data: T) => ReactNode;
};

/** Gère les trois états d'une donnée chargée avec useResource : attente, échec, contenu. */
export function Resource<T>({ resource, rows, children }: ResourceProps<T>) {
  const { data, error, reload } = resource;
  return (
    <>
      {error && (
        <Alert>
          <p>{error}</p>
          <Button size="sm" onClick={reload}>
            Réessayer
          </Button>
        </Alert>
      )}
      {data !== null ? children(data) : !error && <Skeleton rows={rows} />}
    </>
  );
}
