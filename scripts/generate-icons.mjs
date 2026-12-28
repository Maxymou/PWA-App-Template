#!/usr/bin/env node
// Génère les icônes PWA par défaut à partir de la couleur principale d'app.config.json.
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = path.join(import.meta.dirname, '..');
const { primaryColor } = JSON.parse(await readFile(path.join(root, 'app.config.json'), 'utf8'));
const output = path.join(root, 'frontend/public/icons');

/** Trois blocs et un disque : un socle, et la pièce que chaque application y ajoute. */
const icon = ({ scale, radius }) => {
  const offset = (512 * (1 - scale)) / 2;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
    <rect width="512" height="512" rx="${radius}" fill="${primaryColor}"/>
    <g transform="translate(${offset} ${offset}) scale(${scale})" fill="#fff">
      <rect x="112" y="112" width="132" height="132" rx="24"/>
      <rect x="112" y="268" width="132" height="132" rx="24"/>
      <rect x="268" y="268" width="132" height="132" rx="24"/>
      <circle cx="334" cy="178" r="66"/>
    </g></svg>`);
};

await mkdir(output, { recursive: true });
const variants = [
  ['icon-192.png', 192, { scale: 1, radius: 112 }],
  ['icon-512.png', 512, { scale: 1, radius: 112 }],
  // Fond plein bord : Android découpe la forme, iOS arrondit lui-même les coins.
  ['icon-maskable-512.png', 512, { scale: 0.85, radius: 0 }],
  ['apple-touch-icon.png', 180, { scale: 1, radius: 0 }],
];
for (const [name, size, options] of variants) {
  await sharp(icon(options)).resize(size, size).png({ compressionLevel: 9 }).toFile(path.join(output, name));
}
console.log(`Icônes générées dans ${path.relative(root, output)}.`);
