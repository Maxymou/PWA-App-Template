import { z } from 'zod';
import { trimmed } from '../../lib/validate.ts';

const username = z
  .string({ error: 'Identifiant requis.' })
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9][a-z0-9._@-]{1,63}$/,
    'De 2 à 64 caractères : lettres sans accent, chiffres, « . », « _ », « @ », « - ».',
  );
const role = z.enum(['user', 'admin'], { error: 'Rôle invalide.' });
// La politique complète est appliquée par le service, qui connaît l'identifiant.
const password = z.string({ error: 'Mot de passe requis.' }).max(1024, 'Mot de passe trop long.');

export const createUserSchema = z.strictObject({
  username,
  displayName: trimmed(80).default(''),
  role: role.default('user'),
  password,
});

export const updateUserSchema = z.strictObject({
  username: username.optional(),
  displayName: trimmed(80).optional(),
  role: role.optional(),
  active: z.boolean({ error: 'Valeur booléenne attendue.' }).optional(),
});

export const resetPasswordSchema = z.strictObject({ password });

export type CreateUserInput = z.output<typeof createUserSchema>;
export type UpdateUserInput = z.output<typeof updateUserSchema>;
