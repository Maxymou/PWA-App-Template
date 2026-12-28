import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { ADMIN_STATE } from './helpers.ts';

test.use({ storageState: ADMIN_STATE });

/** Attend que le service worker contrôle la page. */
async function openInstalled(page: Page) {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}

test('Chromium juge l’application installable', async ({ page }) => {
  await openInstalled(page);
  const devtools = await page.context().newCDPSession(page);
  const { installabilityErrors } = await devtools.send('Page.getInstallabilityErrors');
  // Les contextes de test sont en navigation privée, où l'installation est toujours refusée.
  expect(installabilityErrors.filter(({ errorId }) => errorId !== 'in-incognito')).toEqual([]);
  const { errors } = await devtools.send('Page.getAppManifest');
  expect(errors).toEqual([]);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', /\.png/);
});

test('hors connexion, l’application s’ouvre et l’explique', async ({ page, context }) => {
  await openInstalled(page);
  await context.setOffline(true);
  await expect(page.getByText(/Hors connexion/)).toBeVisible();
  await page.goto('/notes');
  await expect(page.getByRole('heading', { name: 'Vous êtes hors connexion' })).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByRole('heading', { name: 'Notes' })).toBeVisible();
});

test('aucune donnée privée dans les caches du navigateur', async ({ page }) => {
  await openInstalled(page);
  for (const url of ['/notes', '/admin/users', '/settings']) {
    await page.goto(url);
    await expect(page.locator('h1')).toBeVisible();
  }
  const cached = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) urls.push(new URL(request.url).pathname);
    }
    return urls;
  });
  expect(cached.length).toBeGreaterThan(5);
  expect(cached.filter((url) => url.startsWith('/api') || url.includes('manifest.webmanifest'))).toEqual([]);
});

test('propose la nouvelle version et ne recharge qu’après accord', async ({ page }) => {
  test.skip(Boolean(process.env.E2E_BASE_URL), 'Demande de modifier le build servi.');
  const file = path.join(import.meta.dirname, '../frontend/dist/sw.js');
  const original = readFileSync(file);
  await openInstalled(page);
  try {
    appendFileSync(file, '\n// nouvelle version');
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update());
    await expect(page.getByText('Nouvelle version disponible')).toBeVisible();
    const reloaded = page.waitForEvent('load');
    await page.getByRole('button', { name: 'Actualiser' }).click();
    await reloaded;
    await expect(page.getByRole('heading', { name: /^Bonjour/ })).toBeVisible();
    await expect(page.getByText('Nouvelle version disponible')).toHaveCount(0);
  } finally {
    writeFileSync(file, original);
  }
});
