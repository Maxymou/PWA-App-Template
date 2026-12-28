import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { ADMIN_STATE, expectNoHorizontalOverflow } from './helpers.ts';

test.use({ storageState: ADMIN_STATE });

const PAGES = [
  '/',
  '/notes',
  '/settings',
  '/about',
  '/admin/users',
  '/admin/customization',
  '/admin/system',
  '/absente',
];
const ICON = path.join(import.meta.dirname, '../frontend/public/icons/icon-512.png');

test('le module d’exemple crée, modifie et supprime une note', async ({ page }) => {
  await page.goto('/notes');
  await page.getByRole('button', { name: 'Nouvelle note' }).click();
  await page.getByLabel('Titre').fill('Courses');
  await page.getByLabel('Contenu').fill('<b>Pain</b>');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('<b>Pain</b>')).toBeVisible();

  await page.getByRole('button', { name: 'Modifier « Courses »' }).click();
  await page.getByLabel('Titre').fill('Marché');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByRole('button', { name: 'Supprimer « Marché »' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect(page.getByText('Aucune note')).toBeVisible();
});

test('la personnalisation s’applique partout, puis se rétablit', async ({ page }) => {
  await page.goto('/admin/customization');
  await page.getByLabel("Nom de l'application").fill('Atelier Nova');
  await page.getByLabel('Nom court').fill('Nova');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Personnalisation enregistrée.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Nova' }).first()).toBeVisible();

  await page.getByLabel('Logo', { exact: true }).setInputFiles(ICON);
  await expect(page.getByText('Logo : image enregistrée.')).toBeVisible();
  await expect(page.locator('.sidebar .brand img')).toHaveAttribute('src', /^\/branding\/logo-/);

  await page.getByLabel("Icône de l'application").setInputFiles(ICON);
  await expect(page.getByText("Icône de l'application : image enregistrée.")).toBeVisible();
  const manifest = await (await page.request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ name: 'Atelier Nova', short_name: 'Nova' });
  for (const { src } of manifest.icons) {
    expect((await page.request.get(src)).headers()['content-type']).toBe('image/png');
  }

  await page.getByLabel('Logo', { exact: true }).setInputFiles({
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
  });
  await expect(page.locator('.toast-danger')).toContainText(/image/i);

  await page.getByRole('button', { name: 'Rétablir les valeurs par défaut' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Rétablir' }).click();
  await expect(page.getByText('Valeurs par défaut rétablies.')).toBeVisible();
  expect((await (await page.request.get('/manifest.webmanifest')).json()).short_name).not.toBe('Nova');
});

test('page Système sans Host API', async ({ page }) => {
  await page.goto('/admin/system');
  await expect(page.getByRole('list', { name: 'État des services' })).toContainText('Désactivée');
  await expect(page.getByText(/demande la Host API/)).toBeVisible();
  await expect(page.getByRole('button', { name: "Mettre à jour l'application" })).toHaveCount(0);
});

// L'interface seule : la vraie Host API a ses propres tests dans tests/host-api.test.mjs.
test('page Système avec la Host API : une mise à jour suivie jusqu’au bout', async ({ page }) => {
  let state: 'none' | 'running' | 'succeeded' = 'none';
  const operation = () => ({
    id: '1',
    action: 'update',
    state,
    startedAt: new Date().toISOString(),
    finishedAt: state === 'succeeded' ? new Date().toISOString() : null,
    output: 'Construction des images',
  });
  const container = (service: string) => ({ service, state: 'running', health: 'healthy', status: 'Up 2 hours' });
  await page.route('**/api/admin/maintenance/status', async (route) => {
    const body = await (await route.fetch()).json();
    const details = { containers: [container('frontend'), container('backend')], lastUpdate: null };
    await route.fulfill({ json: { ...body, host: { state: 'ok', details } } });
  });
  await page.route('**/api/admin/maintenance/operation', (route) =>
    route.fulfill({ json: { operation: state === 'none' ? null : operation() } }),
  );
  await page.route('**/api/admin/maintenance/update', (route) => {
    state = 'running';
    return route.fulfill({ status: 202, json: { operation: operation() } });
  });

  await page.goto('/admin/system');
  await page.getByRole('button', { name: "Mettre à jour l'application" }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mettre à jour' }).click();
  const last = page.getByRole('region', { name: 'Dernière opération' });
  await expect(last).toContainText('En cours');
  await expect(page.getByRole('button', { name: 'Redémarrer les services' })).toBeDisabled();
  state = 'succeeded';
  await expect(last).toContainText('Terminée');
});

test('le menu latéral se replie et s’en souvient', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Replier le menu' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Déplier le menu' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Notes' }).first()).toBeVisible();
});

test('les fenêtres se ferment au clavier et rendent le focus', async ({ page }) => {
  await page.goto('/notes');
  const open = page.getByRole('button', { name: 'Nouvelle note' });
  await open.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(open).toBeFocused();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`accessibilité WCAG 2.2 AA et largeur, thème ${colorScheme}`, async ({ page, browser }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const check = async (target: typeof page, url: string) => {
      await target.goto(url);
      await expect(target.locator('h1')).toBeVisible();
      await expect(target.locator('.skeleton')).toHaveCount(0);
      const { violations } = await new AxeBuilder({ page: target })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(violations.map(({ id, nodes }) => `${url} ${id} ${nodes.map((node) => node.target).join(' ')}`)).toEqual(
        [],
      );
      await expectNoHorizontalOverflow(target);
    };
    for (const url of PAGES) await check(page, url);
    const anonymous = await browser.newContext({ colorScheme, storageState: undefined, reducedMotion: 'reduce' });
    await check(await anonymous.newPage(), '/login');
    await anonymous.close();
  });
}
