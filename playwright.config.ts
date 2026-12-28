import { defineConfig, devices } from '@playwright/test';

// E2E_BASE_URL teste une instance existante (la pile Docker en CI) ; sinon une instance jetable est lancée.
const externalUrl = process.env.E2E_BASE_URL;
const baseURL = externalUrl ?? 'http://localhost:4173';

export default defineConfig({
  testDir: 'e2e',
  // Tous les tests partagent un serveur et sa base : ils s'exécutent dans l'ordre.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL, locale: 'fr-FR', trace: 'retain-on-failure' },
  projects: [
    { name: 'setup', testMatch: 'setup.ts' },
    {
      name: 'ordinateur',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['setup'],
      testIgnore: 'mobile.spec.ts',
    },
    // Moteur Chromium : l'affichage est vérifié, pas le comportement propre à Safari.
    { name: 'mobile', use: { ...devices['Pixel 7'] }, dependencies: ['setup'], testMatch: 'mobile.spec.ts' },
  ],
  webServer: externalUrl
    ? undefined
    : { command: 'node scripts/e2e-server.mjs', url: `${baseURL}/health`, reuseExistingServer: false, timeout: 30_000 },
});
