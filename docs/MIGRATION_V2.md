# Migrer de la V1 à la V2

Les comptes, mots de passe, réglages et images de la V1 sont importés au premier démarrage. Les fichiers V1 restent en place, sans modification.

## Ce qui change

| V1                                         | V2                                          |
| ------------------------------------------ | ------------------------------------------- |
| `users.json`, `app-config.json`            | Base SQLite `/data/app.db`                  |
| `frontend/app.config.js`                   | `app.config.json` à la racine               |
| Jeton DEV saisi dans la page               | Confirmation du mot de passe administrateur |
| Host API sur le port 4878, en `root`       | Socket Unix, compte dédié, facultative      |
| Routes `/api/dev/*`                        | `/api/admin/maintenance/*`                  |
| Logo SVG accepté                           | PNG, JPEG ou WebP seulement                 |
| `SESSION_SECRET`, `DEV_*`, `HOST_API_PORT` | Ne servent plus                             |

À prévoir : tout le monde doit se reconnecter, un logo SVG est à renvoyer en PNG, et un compte dont le mot de passe est encore celui d'exemple (`admin`) devra le changer.

## Serveur qui suit directement ce dépôt

N'utilisez pas `update.sh` de la V1 : il efface les modifications locales et ne sait pas revenir en arrière. Depuis le dossier de l'application :

1. Notez vos modifications locales et reportez-les dans Git si besoin :

   ```bash
   git status --short
   ```

2. Récupérez les scripts V2 à côté, sans toucher à la V1 :

   ```bash
   git fetch origin main && mkdir -p ../v2-tools && git archive origin/main scripts | tar -x -C ../v2-tools
   ```

3. Lancez la mise à jour. Elle sauvegarde la V1, installe la V2 et revient à la V1 en cas d'échec :

   ```bash
   APP_ROOT="$PWD" ../v2-tools/scripts/update.sh
   ```

4. Contrôlez la configuration. Supprimez surtout `COOKIE_SECURE=false`, qui affaiblit le cookie derrière HTTPS :

   ```bash
   ./scripts/check-config.sh
   ```

   Complétez `.env` avec `PUBLIC_URL` et `TRUSTED_PROXY` ([DEPLOYMENT.md](DEPLOYMENT.md)), puis `docker compose up -d --wait`.

5. Retirez l'ancienne Host API si elle était installée. Le nom du service peut différer chez vous :

   ```bash
   sudo systemctl disable --now pwa-app-template-dev-host-api.service
   ```

   ```bash
   sudo rm /etc/systemd/system/pwa-app-template-dev-host-api.service && sudo systemctl daemon-reload
   ```

   Pour la nouvelle : [DEPLOYMENT.md](DEPLOYMENT.md#host-api-facultatif).

## Application créée à partir du template V1

La structure a changé : ne fusionnez pas ligne à ligne. Dans une branche de votre dépôt :

1. Remplacez le socle par celui de la V2, puis reportez votre identité dans `app.config.json` avec `npm run init`.
2. Gardez le **même** `DOCKER_PROJECT_NAME` sur le serveur, sinon l'application démarrera avec des volumes vides.
3. Réécrivez vos pages et routes comme modules ([CREATE_NEW_APP.md](CREATE_NEW_APP.md)). Une route `/api/ma-route` devient un module `ma-route`.
4. Si vos fichiers de données avaient un autre emplacement que `/data` et `/app/runtime`, adaptez-le avant la migration.
5. Essayez sur une copie des volumes, puis suivez la procédure ci-dessus.

## Revenir à la V1

Le retour est automatique si l'installation échoue. Plus tard :

```bash
APP_ROOT="$PWD" ../v2-tools/scripts/update.sh --rollback
```

La V1 reprend ses fichiers tels qu'ils étaient : **les comptes et données créés depuis en V2 n'y figurent pas**. La base V2 est conservée dans un dossier `/data/essai-v2-…`.
