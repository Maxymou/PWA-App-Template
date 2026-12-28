import fs from 'node:fs';
import sharp from 'sharp';
import { describe, expect, test } from 'vitest';
import { appIdentity } from '../src/config/app-identity.ts';
import { startApp } from './helpers.ts';

const png = (width = 300, height = 200) =>
  sharp({ create: { width, height, channels: 4, background: '#cc3300' } })
    .png()
    .toBuffer();
const PNG = { 'content-type': 'image/png' };

describe('personnalisation', () => {
  test('est lisible sans session, modifiable par un administrateur', async () => {
    const app = await startApp();
    const admin = await app.admin({ elevated: false });
    const updated = await admin.patch('/api/app-customization', { name: 'Papoto', primaryColor: '#123456' });
    expect(updated.status).toBe(200);
    expect((await app.client().get('/api/app-customization')).body.customization).toMatchObject({
      name: 'Papoto',
      primaryColor: '#123456',
      shortName: appIdentity.shortName,
    });
    const reset = await admin.post('/api/app-customization/reset');
    expect(reset.body.customization.name).toBe(appIdentity.name);
  });

  test('refuse les valeurs dangereuses', async () => {
    const app = await startApp();
    const admin = await app.admin({ elevated: false });
    for (const body of [
      { websiteUrl: 'javascript:alert(1)' },
      { primaryColor: 'red;background:url(//x)' },
      { logoUrl: 'https://traceur.example/x.png' },
      { supportEmail: 'pas-un-email' },
      { name: '' },
    ]) {
      expect((await admin.patch('/api/app-customization', body)).status, JSON.stringify(body)).toBe(400);
    }
  });

  test('ré-encode le logo et supprime le précédent', async () => {
    const app = await startApp();
    const admin = await app.admin({ elevated: false });
    const hidden = Buffer.concat([await png(2000, 1000), Buffer.from('<script>alert(1)</script>')]);
    const first = (await admin.put('/api/app-customization/logo', hidden, PNG)).body.customization.logoUrl;
    const served = await app.client().get(first);
    expect(served.headers.get('content-type')).toBe('image/png');
    expect(served.headers.get('content-security-policy')).toContain('sandbox');
    expect(served.raw.includes('<script>')).toBe(false);
    expect(await sharp(served.raw).metadata()).toMatchObject({ format: 'png', width: 512, height: 256 });

    await admin.put('/api/app-customization/logo', await png(), PNG);
    expect((await app.client().get(first)).status).toBe(404);
    expect(fs.readdirSync(app.context.config.paths.branding)).toHaveLength(1);
  });

  test("l'icône produit toutes les tailles et alimente le manifest", async () => {
    const app = await startApp();
    const admin = await app.admin({ elevated: false });
    const before = (await app.client().get('/manifest.webmanifest')).body;
    expect(before.icons[0].src).toBe('/icons/icon-192.png');
    expect((await app.client().get('/branding/apple-touch-icon.png')).headers.get('location')).toBe(
      '/icons/apple-touch-icon.png',
    );

    await admin.put('/api/app-customization/icon', await png(), PNG);
    const manifest = (await app.client().get('/manifest.webmanifest')).body;
    for (const icon of manifest.icons) {
      const image = await sharp((await app.client().get(icon.src)).raw).metadata();
      expect(`${image.width}x${image.height}`).toBe(icon.sizes);
    }
    expect(manifest.icons.map((icon: { purpose: string }) => icon.purpose)).toEqual(['any', 'any', 'maskable']);
    const apple = (await app.client().get('/branding/apple-touch-icon.png')).headers.get('location') ?? '';
    expect((await sharp((await app.client().get(apple)).raw).metadata()).width).toBe(180);

    await admin.delete('/api/app-customization/icon');
    expect(fs.readdirSync(app.context.config.paths.branding)).toHaveLength(0);
  });

  test('refuse SVG, faux PNG, fichier vide, tronqué ou trop lourd', async () => {
    const app = await startApp();
    const admin = await app.admin({ elevated: false });
    const send = (content: Buffer, type = 'image/png') =>
      admin.put('/api/app-customization/logo', content, { 'content-type': type });
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script>1</script></svg>');
    expect((await send(svg, 'image/svg+xml')).status).toBe(400);
    expect((await send(svg)).status).toBe(400);
    expect((await send(Buffer.from('MZ pas une image'))).status).toBe(400);
    expect((await send(Buffer.alloc(0))).status).toBe(400);
    expect((await send((await png()).subarray(0, 120))).status).toBe(400);
    expect((await send(Buffer.alloc(2 * 1024 * 1024 + 1))).status).toBe(413);
    expect((await admin.get('/api/app-customization')).body.customization.logoUrl).toBeNull();
  });

  test('ne permet pas de sortir du dossier des images', async () => {
    const app = await startApp();
    for (const file of ['..%2F..%2Fdata%2Fapp.db', '%2e%2e%2fapp-config.json', 'app.db', 'logo-.png']) {
      expect((await app.client().get(`/branding/${file}`)).status).toBe(404);
    }
  });
});
