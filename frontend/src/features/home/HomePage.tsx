import { ArrowRight, Blocks } from 'lucide-react';
import { Link } from 'react-router';
import { useIdentity } from '../../app/identity.tsx';
import { EmptyState, Page } from '../../ui/index.ts';
import { useUser } from '../auth/session.tsx';
import { businessModules } from '../modules.ts';

export function HomePage() {
  const user = useUser();
  const { identity } = useIdentity();
  const modules = businessModules.filter((module) => !module.adminOnly || user.role === 'admin');

  return (
    <Page title={`Bonjour ${user.displayName || user.username}`} description={identity.welcomeText}>
      {modules.length === 0 ? (
        <EmptyState icon={Blocks} title="Aucun module pour le moment">
          Les modules métier de l'application apparaîtront ici.
        </EmptyState>
      ) : (
        <ul className="module-list">
          {modules.map((module) => (
            <li key={module.id}>
              <Link to={module.path}>
                <module.icon aria-hidden="true" />
                <div>
                  <h2>{module.label}</h2>
                  <p>{module.description}</p>
                </div>
                <ArrowRight aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
