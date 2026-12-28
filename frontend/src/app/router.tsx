import { Compass, TriangleAlert } from 'lucide-react';
import { type ComponentType, lazy, type ReactNode } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';
import { LoginPage } from '../features/auth/LoginPage.tsx';
import { RequireAdmin, RequireSession } from '../features/auth/RequireSession.tsx';
import { HomePage } from '../features/home/HomePage.tsx';
import { businessModules } from '../features/modules.ts';
import { Button, ButtonLink, EmptyState, Page } from '../ui/index.ts';
import { AppShell } from './AppShell.tsx';

type Loader = () => Promise<{ default: ComponentType }>;

const page = (path: string, load: Loader, adminOnly = false): RouteObject => {
  const Component = lazy(load);
  const element: ReactNode = <Component />;
  return { path, element: adminOnly ? <RequireAdmin>{element}</RequireAdmin> : element };
};

const NotFoundPage = () => (
  <Page title="Page introuvable">
    <EmptyState
      icon={Compass}
      title="Cette page n'existe pas"
      action={<ButtonLink to="/">Retour à l'accueil</ButtonLink>}
    >
      L'adresse est peut-être incomplète, ou la page a été déplacée.
    </EmptyState>
  </Page>
);

const ErrorPage = () => (
  <main className="full-screen">
    <EmptyState
      icon={TriangleAlert}
      title="L'affichage a rencontré un problème"
      action={
        <Button variant="primary" onClick={() => window.location.reload()}>
          Recharger
        </Button>
      }
    >
      Rechargez la page. Si le problème persiste, prévenez votre administrateur.
    </EmptyState>
  </main>
);

export const router = createBrowserRouter([
  {
    errorElement: <ErrorPage />,
    children: [
      { path: '/login', element: <LoginPage /> },
      {
        element: (
          <RequireSession>
            <AppShell />
          </RequireSession>
        ),
        children: [
          { index: true, element: <HomePage /> },
          ...businessModules.map((module) => page(module.path, module.load, module.adminOnly)),
          page('/settings', () => import('../features/settings/SettingsPage.tsx')),
          page('/about', () => import('../features/about/AboutPage.tsx')),
          page('/admin/users', () => import('../features/users/UsersPage.tsx'), true),
          page('/admin/customization', () => import('../features/customization/CustomizationPage.tsx'), true),
          page('/admin/system', () => import('../features/maintenance/SystemPage.tsx'), true),
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);
