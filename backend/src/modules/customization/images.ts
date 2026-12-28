import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp, { type Sharp } from 'sharp';
import { badRequest } from '../../lib/errors.ts';

export type ImageKind = 'logo' | 'icon';

// Un seul traitement à la fois et aucun cache : l'application vise de petits serveurs.
sharp.concurrency(1);
sharp.cache(false);

const ACCEPTED_FORMATS = new Set(['png', 'jpeg', 'webp']);
const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 };
export const BRANDING_FILE = /^(logo|icon)-[0-9a-f-]{36}(-192|-512|-maskable|-apple)?\.png$/;

export const logoFile = (id: string) => `logo-${id}.png`;
export const iconFiles = (id: string) => ({
  icon192: `icon-${id}-192.png`,
  icon512: `icon-${id}-512.png`,
  maskable: `icon-${id}-maskable.png`,
  apple: `icon-${id}-apple.png`,
});

const open = (input: Buffer) => sharp(input, { limitInputPixels: 40_000_000, failOn: 'error' });

const square = (input: Buffer, size: number, inner: number, background: string | typeof TRANSPARENT) => {
  const before = Math.floor((size - inner) / 2);
  const after = size - inner - before;
  return open(input)
    .rotate()
    .resize(inner, inner, { fit: 'contain', background: TRANSPARENT })
    .extend({ top: before, bottom: after, left: before, right: after, background: TRANSPARENT })
    .flatten(typeof background === 'string' ? { background } : false);
};

/**
 * Décode puis ré-encode l'image en PNG. Le fichier reçu n'est jamais conservé tel quel :
 * métadonnées, contenus cachés et fichiers polyglottes disparaissent.
 */
export async function storeImage(directory: string, kind: ImageKind, input: Buffer, background: string) {
  const metadata = await open(input)
    .metadata()
    .catch(() => null);
  if (!metadata || !ACCEPTED_FORMATS.has(metadata.format ?? '')) {
    throw badRequest('Image non reconnue. Formats acceptés : PNG, JPEG et WebP.');
  }

  const id = crypto.randomUUID();
  const icon = iconFiles(id);
  const outputs: Array<[string, Sharp]> =
    kind === 'logo'
      ? [[logoFile(id), open(input).rotate().resize(512, 512, { fit: 'inside', withoutEnlargement: true })]]
      : [
          [icon.icon192, square(input, 192, 192, TRANSPARENT)],
          [icon.icon512, square(input, 512, 512, TRANSPARENT)],
          // La zone sûre d'une icône maskable est un disque de 80 % : le motif doit y tenir.
          [icon.maskable, square(input, 512, 360, background)],
          [icon.apple, square(input, 180, 150, background)],
        ];

  await fs.mkdir(directory, { recursive: true });
  try {
    for (const [name, image] of outputs) {
      await fs.writeFile(path.join(directory, name), await image.png().toBuffer(), { mode: 0o640, flag: 'wx' });
    }
  } catch (error) {
    await deleteImage(directory, kind, id);
    if (error instanceof Error && 'code' in error) throw error;
    throw badRequest('Image illisible ou endommagée.');
  }
  return id;
}

export async function deleteImage(directory: string, kind: ImageKind, id: string) {
  const names = kind === 'logo' ? [logoFile(id)] : Object.values(iconFiles(id));
  await Promise.all(names.map((name) => fs.rm(path.join(directory, name), { force: true })));
}
