import { expect, type Page } from '@playwright/test';

export const INITIAL_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? 'e2e-initiale-phrase-42';
export const ADMIN_PASSWORD = 'e2e-definitive-phrase-43';
export const ADMIN_STATE = 'test-results/admin.json';

export async function login(page: Page, username: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Identifiant').fill(username);
  await page.getByLabel('Mot de passe', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
}

export async function confirmIdentity(page: Page, password = ADMIN_PASSWORD) {
  const dialog = page.getByRole('dialog', { name: 'Confirmez votre identité' });
  await dialog.getByLabel('Votre mot de passe').fill(password);
  await dialog.getByRole('button', { name: 'Confirmer' }).click();
  await expect(dialog).toBeHidden();
}

export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `débordement horizontal sur ${page.url()}`).toBeLessThanOrEqual(0);
}
