import express, { Router } from 'express';
import { appIdentity } from '../../config/app-identity.ts';
import type { AppContext } from '../../context.ts';
import { badRequest, notFound } from '../../lib/errors.ts';
import { parseInput } from '../../lib/validate.ts';
import { currentUser, requireAdmin } from '../../middleware/auth.ts';
import { customizationSchema } from './customization.service.ts';
import { BRANDING_FILE, type ImageKind } from './images.ts';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/** /api/app-customization */
export function createCustomizationRouter({ customization, logger }: AppContext) {
  const router = Router();

  // Public : la page de connexion affiche le nom et le logo.
  router.get('/', (_req, res) => {
    res.json({ customization: customization.get() });
  });

  // requireAdmin passe avant la lecture du fichier : un anonyme ne peut pas envoyer 2 Mo.
  router.use(requireAdmin);

  router.patch('/', (req, res) => {
    const input = parseInput(customizationSchema, req.body);
    const updated = customization.update(input);
    logger.audit('customization.updated', { actor: currentUser(req).id, changes: Object.keys(input) });
    res.json({ customization: updated });
  });

  router.post('/reset', async (req, res) => {
    const updated = await customization.reset();
    logger.audit('customization.reset', { actor: currentUser(req).id });
    res.json({ customization: updated });
  });

  for (const kind of ['logo', 'icon'] satisfies ImageKind[]) {
    router.put(`/${kind}`, express.raw({ type: IMAGE_TYPES, limit: '2mb' }), async (req, res) => {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        throw badRequest('Formats acceptés : PNG, JPEG et WebP.');
      }
      const updated = await customization.setImage(kind, req.body);
      logger.audit(`customization.${kind}_replaced`, { actor: currentUser(req).id });
      res.json({ customization: updated });
    });

    router.delete(`/${kind}`, async (req, res) => {
      const updated = await customization.removeImage(kind);
      logger.audit(`customization.${kind}_removed`, { actor: currentUser(req).id });
      res.json({ customization: updated });
    });
  }

  return router;
}

/** Images publiques et manifest, servis à la racine du site. */
export function createBrandingRouter({ customization }: AppContext) {
  const router = Router();

  // Adresses fixes utilisées par index.html, lues avant l'exécution du JavaScript (iOS).
  router.get('/branding/apple-touch-icon.png', (_req, res) => {
    res
      .set('Cache-Control', 'no-cache')
      .redirect(302, customization.get().icons?.apple ?? '/icons/apple-touch-icon.png');
  });
  router.get('/branding/favicon.png', (_req, res) => {
    res.set('Cache-Control', 'no-cache').redirect(302, customization.get().icons?.icon192 ?? '/icons/icon-192.png');
  });

  router.get('/branding/:file', (req, res, next) => {
    if (!BRANDING_FILE.test(req.params.file)) throw notFound();
    // Le nom contient un identifiant unique : le contenu d'une adresse ne change jamais.
    res.sendFile(req.params.file, { root: customization.directory, immutable: true, maxAge: '30d' }, (error) => {
      if (error) next(res.headersSent ? error : notFound());
    });
  });

  router.get('/manifest.webmanifest', (_req, res) => {
    const current = customization.get();
    const icons = current.icons ?? {
      icon192: '/icons/icon-192.png',
      icon512: '/icons/icon-512.png',
      maskable: '/icons/icon-maskable-512.png',
    };
    const background = current.defaultTheme === 'dark' ? appIdentity.background.dark : appIdentity.background.light;
    res.set('Cache-Control', 'no-cache').type('application/manifest+json');
    res.send(
      JSON.stringify({
        id: '/',
        name: current.name,
        short_name: current.shortName,
        description: current.description,
        lang: appIdentity.locale,
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: background,
        theme_color: background,
        icons: [
          { src: icons.icon192, sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: icons.icon512, sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: icons.maskable, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      }),
    );
  });

  return router;
}
