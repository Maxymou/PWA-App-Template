import { expect, test } from '@playwright/test';
import { ADMIN_PASSWORD, login } from './helpers.ts';

test('refuse de mauvais identifiants sans préciser lequel est faux', async ({ page }) => {
  await login(page, 'inconnu', 'mauvais-mot-de-passe');
  await expect(page.getByRole('alert')).toContainText('Identifiants invalides.');
  await expect(page).toHaveURL('/login');
});

test('connexion, retour à la page demandée, puis déconnexion', async ({ page }) => {
  await page.goto('/settings');
  await expect(page).toHaveURL('/login');
  await login(page, 'admin', ADMIN_PASSWORD);
  await expect(page).toHaveURL('/settings');

  await page.getByRole('button', { name: /^Compte de/ }).click();
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL('/login');
  await page.goto('/admin/users');
  await expect(page).toHaveURL('/login');
});

test('ramène à la connexion quand la session n’existe plus', async ({ page, context }) => {
  await login(page, 'admin', ADMIN_PASSWORD);
  await expect(page.getByRole('heading', { name: /^Bonjour/ })).toBeVisible();
  await context.clearCookies();
  await page.getByRole('link', { name: 'Notes' }).first().click();
  await expect(page).toHaveURL('/login');
});

test('le cookie de session est invisible pour JavaScript', async ({ page, context }) => {
  await login(page, 'admin', ADMIN_PASSWORD);
  await expect(page.getByRole('heading', { name: /^Bonjour/ })).toBeVisible();
  expect(await page.evaluate(() => document.cookie)).toBe('');
  const [cookie] = await context.cookies();
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict' });
});
