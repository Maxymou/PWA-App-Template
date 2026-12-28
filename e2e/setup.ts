import { expect, test } from '@playwright/test';
import { ADMIN_PASSWORD, ADMIN_STATE, INITIAL_PASSWORD, login } from './helpers.ts';

test('le premier administrateur doit remplacer son mot de passe initial', async ({ page }) => {
  await page.goto('/admin/users');
  await expect(page).toHaveURL('/login');
  await login(page, 'admin', INITIAL_PASSWORD);

  await expect(page.getByRole('heading', { name: 'Choisissez votre mot de passe' })).toBeVisible();
  await page.getByLabel('Mot de passe actuel').fill(INITIAL_PASSWORD);
  await page.getByLabel('Nouveau mot de passe', { exact: true }).fill(ADMIN_PASSWORD);
  await page.getByLabel('Confirmez le nouveau').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Changer le mot de passe' }).click();

  await expect(page.getByRole('heading', { name: 'Utilisateurs' })).toBeVisible();
  await page.context().storageState({ path: ADMIN_STATE });
});
