import type { ReactNode } from 'react';
import { useIdentity } from '../../app/identity.tsx';
import { Logo } from '../../app/Logo.tsx';
import { useDocumentTitle } from '../../lib/hooks.ts';

/** Écrans plein cadre, avant l'accès à l'application. */
export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  const { identity } = useIdentity();
  useDocumentTitle(title, identity.name);
  return (
    <div className="auth">
      <aside className="auth-brand" aria-hidden="true">
        <p>{identity.name}</p>
        <span>{identity.description}</span>
      </aside>
      <main className="auth-main">
        <div className="auth-content">
          <Logo />
          <h1>{title}</h1>
          {children}
        </div>
      </main>
    </div>
  );
}
