import fs from 'node:fs';
import { z } from 'zod';

// Source unique de l'identité : app.config.json à la racine, partagée avec le frontend.
const identitySchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
  name: z.string().min(1),
  shortName: z.string().min(1),
  description: z.string(),
  welcomeText: z.string(),
  organizationName: z.string(),
  supportEmail: z.string(),
  websiteUrl: z.string(),
  githubUrl: z.string(),
  primaryColor: z.string().regex(/^#[0-9a-f]{6}$/i),
  defaultTheme: z.enum(['system', 'light', 'dark']),
  locale: z.string(),
  background: z.object({ light: z.string(), dark: z.string() }),
});

const readJson = (relativePath: string): unknown =>
  JSON.parse(fs.readFileSync(new URL(relativePath, import.meta.url), 'utf8'));

export const appIdentity = identitySchema.parse(readJson('../../../app.config.json'));
export const appVersion = z.object({ version: z.string() }).parse(readJson('../../../package.json')).version;
