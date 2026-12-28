import '@fontsource-variable/instrument-sans/wght.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/ui.css';
import './styles/shell.css';
import './styles/features.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { IdentityProvider } from './app/identity.tsx';
import { router } from './app/router.tsx';
import { ElevationPrompt } from './features/auth/Elevation.tsx';
import { SessionProvider } from './features/auth/session.tsx';
import { watchInstallPrompt } from './features/pwa/platform.ts';
import { UpdatePrompt } from './features/pwa/UpdatePrompt.tsx';
import { ConfirmProvider, ToastProvider } from './ui/index.ts';

watchInstallPrompt();

const root = document.getElementById('root');
if (!root) throw new Error('Élément #root introuvable.');

createRoot(root).render(
  <StrictMode>
    <IdentityProvider>
      <ToastProvider>
        <SessionProvider>
          <ConfirmProvider>
            <RouterProvider router={router} />
            <ElevationPrompt />
            <UpdatePrompt />
          </ConfirmProvider>
        </SessionProvider>
      </ToastProvider>
    </IdentityProvider>
  </StrictMode>,
);
