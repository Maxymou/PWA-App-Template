import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type { AppContext } from './context.ts';
import { isKnownHashFormat, verifyPassword } from './lib/password-hash.ts';
import { type CustomizationInput, customizationSchema } from './modules/customization/customization.service.ts';

const MARKER = 'v1-import';
const DEFAULT_V1_PASSWORDS = ['admin', 'changer-ce-mot-de-passe'];

const legacyUserSchema = z.object({
  id: z.string().min(1),
  username: z.string().min(1),
  displayName: z.string().nullish(),
  role: z.enum(['user', 'admin']),
  active: z.boolean().optional(),
  passwordHash: z.string().refine(isKnownHashFormat, 'format de hachage inconnu'),
  createdAt: z.string().nullish(),
  lastLoginAt: z.string().nullish(),
});
const legacyStoreSchema = z.object({ users: z.array(legacyUserSchema) });

// La V1 écrivait ses valeurs par défaut dans le fichier : elles ne sont pas une personnalisation.
const V1_DEFAULTS: Record<string, string> = {
  appName: 'PWA App Template',
  shortName: 'PWA Template',
  description: 'Application PWA de base',
  welcomeText: 'Bienvenue sur PWA App Template',
  primaryColor: '#2563eb',
};
const FIELD_NAMES = {
  appName: 'name',
  shortName: 'shortName',
  description: 'description',
  welcomeText: 'welcomeText',
  organizationName: 'organizationName',
  supportEmail: 'supportEmail',
  primaryColor: 'primaryColor',
  githubUrl: 'githubUrl',
  websiteUrl: 'websiteUrl',
} as const;

const readJson = async (file: string): Promise<unknown> => {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw new Error(`Import V1 : ${file} est illisible. Rien n'a été modifié.`, { cause: error });
  }
};

const toTimestamp = (value: string | null | undefined) => {
  const timestamp = Date.parse(value ?? '');
  return Number.isNaN(timestamp) ? null : timestamp;
};

/**
 * Reprend une seule fois les données de la V1. Les fichiers d'origine ne sont ni modifiés
 * ni supprimés. Un fichier utilisateurs invalide bloque le démarrage au lieu de perdre des comptes.
 */
export async function importLegacyData({ config, db, users, customization, logger, now }: AppContext) {
  if (db.get('SELECT 1 FROM settings WHERE key = ?', MARKER)) return;

  if (users.count() === 0) {
    const content = await readJson(config.paths.legacyUsers);
    if (content !== null) {
      const parsed = legacyStoreSchema.safeParse(content);
      if (!parsed.success) {
        const details = parsed.error.issues.map((issue) => `${issue.path.join('.')} : ${issue.message}`).join(' ; ');
        throw new Error(`Import V1 : ${config.paths.legacyUsers} est invalide (${details}).`);
      }
      const rows: Array<{ user: z.output<typeof legacyUserSchema>; mustChange: boolean }> = [];
      for (const user of parsed.data.users) {
        let mustChange = false;
        for (const candidate of DEFAULT_V1_PASSWORDS) {
          mustChange ||= await verifyPassword(candidate, user.passwordHash);
        }
        rows.push({ user, mustChange });
      }
      db.transaction(() => {
        for (const { user, mustChange } of rows) {
          db.run(
            `INSERT INTO users (id, username, display_name, role, active, password_hash, must_change_password, created_at, last_login_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            user.id,
            user.username.trim().toLowerCase(),
            user.displayName ?? '',
            user.role,
            user.active === false ? 0 : 1,
            user.passwordHash,
            mustChange ? 1 : 0,
            toTimestamp(user.createdAt) ?? now(),
            toTimestamp(user.lastLoginAt),
          );
        }
      });
      logger.info('Utilisateurs V1 importés', { count: rows.length });
    }
  }

  if (!customization.exists()) {
    const content = (await readJson(config.paths.legacyCustomization)) as Record<string, unknown> | null;
    if (content !== null) {
      const values: CustomizationInput = {};
      for (const [oldName, newName] of Object.entries(FIELD_NAMES)) {
        const value = content[oldName];
        if (typeof value !== 'string' || value === '' || value === V1_DEFAULTS[oldName]) continue;
        const parsed = customizationSchema.safeParse({ [newName]: value });
        if (parsed.success) Object.assign(values, parsed.data);
        else logger.warn('Personnalisation V1 ignorée : valeur invalide', { field: oldName });
      }
      customization.update(values);

      for (const [field, kind] of [
        ['logoUrl', 'logo'],
        ['pwaIconUrl', 'icon'],
      ] as const) {
        const url = content[field];
        if (typeof url !== 'string' || !url.startsWith('/uploads/')) continue;
        try {
          await customization.setImage(
            kind,
            await fs.readFile(path.join(config.paths.legacyUploads, path.basename(url))),
          );
        } catch (error) {
          logger.warn('Image V1 non reprise : à téléverser de nouveau en PNG, JPEG ou WebP', { field, error });
        }
      }
      logger.info('Personnalisation V1 importée', { fields: Object.keys(values) });
    }
  }

  db.run('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)', MARKER, '{}', now());
}
