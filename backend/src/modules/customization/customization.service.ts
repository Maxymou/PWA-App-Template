import { z } from 'zod';
import { appIdentity } from '../../config/app-identity.ts';
import type { BaseContext } from '../../context.ts';
import { trimmed } from '../../lib/validate.ts';
import { deleteImage, type ImageKind, iconFiles, logoFile, storeImage } from './images.ts';

const optionalUrl = z.union([z.literal(''), z.url({ protocol: /^https?$/, error: 'URL http(s) attendue.' }).max(240)], {
  error: 'URL http(s) attendue.',
});

export const customizationSchema = z.strictObject({
  name: trimmed(80).min(1, 'Nom requis.').optional(),
  shortName: trimmed(24).min(1, 'Nom court requis.').optional(),
  description: trimmed(300).optional(),
  welcomeText: trimmed(200).optional(),
  organizationName: trimmed(120).optional(),
  supportEmail: z
    .union([z.literal(''), z.email({ error: 'Adresse e-mail invalide.' }).max(160)], {
      error: 'Adresse e-mail invalide.',
    })
    .optional(),
  websiteUrl: optionalUrl.optional(),
  githubUrl: optionalUrl.optional(),
  primaryColor: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i, 'Couleur hexadécimale attendue (#rrggbb).')
    .optional(),
  defaultTheme: z.enum(['system', 'light', 'dark'], { error: 'Thème invalide.' }).optional(),
});

export type CustomizationInput = z.output<typeof customizationSchema>;
type Stored = { values: CustomizationInput; logoId?: string; iconId?: string };

const SETTING_KEY = 'customization';
const ID_FIELD = { logo: 'logoId', icon: 'iconId' } as const;

export type CustomizationService = ReturnType<typeof createCustomizationService>;

export function createCustomizationService({ config, db, now }: BaseContext) {
  const directory = config.paths.branding;

  const read = (): Stored => {
    const row = db.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', SETTING_KEY);
    return row ? (JSON.parse(row.value) as Stored) : { values: {} };
  };
  const write = (stored: Stored) =>
    db.run(
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      SETTING_KEY,
      JSON.stringify(stored),
      now(),
    );

  const get = () => {
    const { values, logoId, iconId } = read();
    const { id, name, shortName, description, welcomeText, organizationName } = appIdentity;
    const { supportEmail, websiteUrl, githubUrl, primaryColor, defaultTheme } = appIdentity;
    const icons = iconId ? iconFiles(iconId) : null;
    return {
      id,
      name,
      shortName,
      description,
      welcomeText,
      organizationName,
      supportEmail,
      websiteUrl,
      githubUrl,
      primaryColor,
      defaultTheme,
      ...values,
      logoUrl: logoId ? `/branding/${logoFile(logoId)}` : null,
      icons: icons
        ? {
            icon192: `/branding/${icons.icon192}`,
            icon512: `/branding/${icons.icon512}`,
            maskable: `/branding/${icons.maskable}`,
            apple: `/branding/${icons.apple}`,
          }
        : null,
    };
  };

  /** Seules les valeurs différentes d'app.config.json sont stockées : les autres suivent les mises à jour. */
  const update = (input: CustomizationInput) => {
    db.transaction(() => {
      const stored = read();
      const merged = { ...stored.values, ...input };
      const values = Object.fromEntries(
        Object.entries(merged).filter(([key, value]) => value !== appIdentity[key as keyof typeof appIdentity]),
      ) as CustomizationInput;
      write({ ...stored, values });
    });
    return get();
  };

  const replaceImageId = (kind: ImageKind, nextId: string | undefined) =>
    db.transaction(() => {
      const stored = read();
      const previousId = stored[ID_FIELD[kind]];
      write({ ...stored, [ID_FIELD[kind]]: nextId });
      return previousId;
    });

  return {
    directory,
    get,
    update,
    exists: () => db.get('SELECT 1 FROM settings WHERE key = ?', SETTING_KEY) !== undefined,

    async setImage(kind: ImageKind, content: Buffer) {
      const id = await storeImage(directory, kind, content, get().primaryColor);
      const previousId = replaceImageId(kind, id);
      if (previousId) await deleteImage(directory, kind, previousId);
      return get();
    },

    async removeImage(kind: ImageKind) {
      const previousId = replaceImageId(kind, undefined);
      if (previousId) await deleteImage(directory, kind, previousId);
      return get();
    },

    async reset() {
      const { logoId, iconId } = read();
      write({ values: {} });
      if (logoId) await deleteImage(directory, 'logo', logoId);
      if (iconId) await deleteImage(directory, 'icon', iconId);
      return get();
    },
  };
}
