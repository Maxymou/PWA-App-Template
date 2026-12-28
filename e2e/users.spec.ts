import { expect, test } from '@playwright/test';
import { ADMIN_PASSWORD, confirmIdentity, login } from './helpers.ts';

const TEMPORARY = 'mot-de-passe-temporaire-1';
const PERSONAL = 'phrase-personnelle-et-longue';

test('cycle de vie d’un utilisateur et droits d’accès', async ({ page, browser }) => {
  await login(page, 'admin', ADMIN_PASSWORD);
  await expect(page.getByRole('heading', { name: /^Bonjour/ })).toBeVisible();
  await page.goto('/admin/users');

  // Création : l'action sensible demande de confirmer le mot de passe.
  await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
  const form = page.getByRole('dialog', { name: 'Nouvel utilisateur' });
  await form.getByLabel('Identifiant').fill('camille');
  await form.getByLabel('Nom affiché').fill('Camille');
  await form.getByLabel('Mot de passe temporaire').fill(TEMPORARY);
  await form.getByRole('button', { name: "Créer l'utilisateur" }).click();
  await confirmIdentity(page);
  const row = page.getByRole('row', { name: /camille/ });
  await expect(row).toContainText('Mot de passe temporaire');

  // Première connexion de cet utilisateur, dans un autre navigateur.
  const other = await browser.newContext();
  const theirs = await other.newPage();
  await login(theirs, 'camille', TEMPORARY);
  await theirs.getByLabel('Mot de passe actuel').fill(TEMPORARY);
  await theirs.getByLabel('Nouveau mot de passe', { exact: true }).fill(PERSONAL);
  await theirs.getByLabel('Confirmez le nouveau').fill(PERSONAL);
  await theirs.getByRole('button', { name: 'Changer le mot de passe' }).click();
  await expect(theirs.getByRole('heading', { name: /Camille/ })).toBeVisible();

  // Ni menu, ni page, ni API d'administration.
  await expect(theirs.getByRole('link', { name: 'Utilisateurs' })).toHaveCount(0);
  for (const path of ['/admin/users', '/admin/customization', '/admin/system']) {
    await theirs.goto(path);
    await expect(theirs).toHaveURL('/');
  }
  for (const path of ['/api/admin/users', '/api/admin/maintenance/status']) {
    expect((await theirs.request.get(path)).status()).toBe(403);
  }

  // Désactivation : la session ouverte est coupée.
  await page.getByRole('button', { name: 'Modifier camille' }).click();
  await page.getByLabel(/Compte actif/).uncheck();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(row).toContainText('Désactivé');
  await theirs.goto('/');
  await expect(theirs).toHaveURL('/login');
  await other.close();

  await page.getByRole('button', { name: 'Supprimer camille' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect(row).toHaveCount(0);
});

test('le dernier administrateur ne peut pas perdre ses droits', async ({ page }) => {
  await login(page, 'admin', ADMIN_PASSWORD);
  await expect(page.getByRole('heading', { name: /^Bonjour/ })).toBeVisible();
  await page.goto('/admin/users');
  await expect(page.getByRole('button', { name: 'Supprimer admin' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Modifier admin' }).click();
  await page.getByLabel('Rôle').selectOption('user');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await confirmIdentity(page);
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(/administrateur/i);
});
