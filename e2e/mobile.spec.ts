import { expect, test } from '@playwright/test';
import { ADMIN_STATE, expectNoHorizontalOverflow } from './helpers.ts';

test.use({ storageState: ADMIN_STATE });

test('la navigation mobile mène à toutes les pages, sans débordement', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.sidebar')).toBeHidden();
  for (const [label, url] of [
    ['Utilisateurs', '/admin/users'],
    ['Personnalisation', '/admin/customization'],
    ['Système', '/admin/system'],
    ['Paramètres', '/settings'],
  ] as const) {
    await page.getByRole('button', { name: 'Plus' }).click();
    await page.getByRole('dialog', { name: 'Menu' }).getByRole('link', { name: label }).click();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole('heading', { level: 1, name: label })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }
});

test('rien ne déborde sur un écran de 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const url of ['/', '/notes', '/settings', '/about', '/admin/users', '/admin/customization', '/admin/system']) {
    await page.goto(url);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('.skeleton')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
  }
});

test('les cibles tactiles de la barre mobile sont assez grandes', async ({ page }) => {
  await page.goto('/');
  for (const target of await page.locator('.tabbar .nav-link, .topbar .avatar').all()) {
    const box = await target.boundingBox();
    expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(40);
  }
});
