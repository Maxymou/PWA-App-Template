import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import identity from '../app.config.json' with { type: 'json' };
import rootPackage from '../package.json' with { type: 'json' };

const backend = process.env.BACKEND_URL ?? 'http://127.0.0.1:3000';
const proxy = Object.fromEntries(
  ['/api', '/branding', '/manifest.webmanifest', '/health'].map((path) => [path, { target: backend, xfwd: true }]),
);

const escapeHtml = (value: string) => value.replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`);

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'app-identity',
      transformIndexHtml: (html) =>
        html
          .replaceAll('%APP_LOCALE%', escapeHtml(identity.locale))
          .replaceAll('%APP_NAME%', escapeHtml(identity.name))
          .replaceAll('%APP_SHORT_NAME%', escapeHtml(identity.shortName))
          .replaceAll('%APP_DESCRIPTION%', escapeHtml(identity.description))
          .replaceAll('%BACKGROUND_LIGHT%', escapeHtml(identity.background.light))
          .replaceAll('%BACKGROUND_DARK%', escapeHtml(identity.background.dark)),
    },
    VitePWA({
      // La nouvelle version attend l'accord de l'utilisateur : aucune saisie n'est perdue.
      registerType: 'prompt',
      injectRegister: false,
      // Le manifest vient du backend, car le nom et les icônes sont personnalisables.
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,svg}', 'icons/*.png'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/branding\//, /^\/health$/, /^\/manifest\.webmanifest$/],
        cleanupOutdatedCaches: true,
        // Seules les images publiques de l'identité sont mises en cache. Jamais /api.
        runtimeCaching: [
          {
            urlPattern: /\/branding\/(logo|icon)-[^/]+\.png$/,
            handler: 'CacheFirst',
            options: { cacheName: 'branding', expiration: { maxEntries: 8 }, cacheableResponse: { statuses: [200] } },
          },
        ],
      },
    }),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(rootPackage.version),
    __APP_REVISION__: JSON.stringify(process.env.APP_REVISION ?? 'dev'),
  },
  // La CSP interdit les polices en data: ; aucun fichier n'est donc intégré au CSS.
  build: { assetsInlineLimit: 0 },
  server: { port: 5173, proxy },
  preview: { port: 4173, proxy },
  test: { environment: 'jsdom', setupFiles: ['test/setup.ts'], include: ['test/**/*.test.{ts,tsx}'] },
});
