import { z } from 'zod';
import { badRequest, type FieldErrors } from './errors.ts';

/** Valide une entrée. Les champs inconnus sont refusés si le schéma est un z.strictObject. */
export function parseInput<Schema extends z.ZodType>(schema: Schema, input: unknown): z.output<Schema> {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;

  const fields: FieldErrors = {};
  for (const issue of result.error.issues) {
    fields[issue.path.join('.') || '_'] ??= issue.message;
  }
  throw badRequest(Object.values(fields)[0] ?? 'Données invalides.', fields);
}

export const trimmed = (max: number) =>
  z.string({ error: 'Texte attendu.' }).trim().max(max, `${max} caractères maximum.`);

export const idParam = z.strictObject({ id: z.uuid({ error: 'Identifiant invalide.' }) });
