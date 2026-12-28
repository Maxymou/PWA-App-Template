# PWA App Template

Socle pour créer des applications web installables (PWA) et auto-hébergées : comptes, sessions, administration, personnalisation, mises à jour réversibles. Vous ajoutez vos modules métier, le reste est prêt.

[![CI](https://github.com/Maxymou/PWA-App-Template/actions/workflows/ci.yml/badge.svg)](https://github.com/Maxymou/PWA-App-Template/actions/workflows/ci.yml)

- **Interface** : React 19, mode clair et sombre, ordinateur, tablette, mobile, WCAG 2.2 AA.
- **Backend** : Express 5 en TypeScript, base SQLite dans un seul fichier, aucun serveur externe.
- **Exploitation** : Docker Compose, conteneurs sans privilèges, sauvegarde, mise à jour avec retour automatique.

## Démarrer une nouvelle application

1. Sur GitHub, **Use this template**, puis clonez votre dépôt.
2. Donnez-lui son identité (Node.js 22.22 ou plus récent) :

   ```bash
   npm ci
   npm run init
   ```

3. Développez sur `http://localhost:5173` (compte `admin` / `admin-dev`) :

   ```bash
   npm run dev
   ```

Guide complet, avec l'ajout d'un module : [docs/CREATE_NEW_APP.md](docs/CREATE_NEW_APP.md).

## Installer sur un serveur

Il faut Docker 25 ou plus récent avec Compose 2.24 ou plus récent, Git et `curl`.

```bash
./scripts/setup-env.sh
```

```bash
docker compose up -d --build --wait
```

Le premier script crée `.env` et affiche un mot de passe aléatoire, à changer dès la première connexion. HTTPS, Nginx Proxy Manager et Proxmox : [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Au quotidien

| Besoin                            | Commande                                                           |
| --------------------------------- | ------------------------------------------------------------------ |
| Mettre à jour                     | `./scripts/update.sh` (`--check` pour regarder seulement)          |
| Revenir à la version précédente   | `./scripts/update.sh --rollback`                                   |
| Sauvegarder / restaurer           | `./scripts/backup.sh` / `./scripts/restore.sh <archive>`           |
| Contrôler la configuration        | `./scripts/check-config.sh`                                        |
| Mot de passe administrateur perdu | `docker compose exec backend node src/cli.ts reset-password admin` |
| Lire les journaux                 | `docker compose logs --tail=200 backend`                           |
| Tout vérifier avant un commit     | `npm run check`, puis `npm run test:e2e`                           |

## Organisation

```txt
app.config.json     Identité par défaut : la seule source
backend/src/        API : config, db, middleware, modules/<module>
frontend/src/       Interface : app (cadre), features/<écran>, ui (composants), styles
scripts/            Initialisation, mise à jour, sauvegarde
host-tools/         Host API facultative
tests/, e2e/        Tests des scripts et parcours dans un navigateur
```

## Documentation

- [Créer une application et ajouter un module](docs/CREATE_NEW_APP.md)
- [Architecture](docs/ARCHITECTURE.md) et [design system](docs/DESIGN_SYSTEM.md)
- [Déploiement](docs/DEPLOYMENT.md), [sauvegarde](docs/BACKUP_RESTORE.md), [mise à jour et retour arrière](docs/UPDATE_AND_ROLLBACK.md)
- [Migrer depuis la V1](docs/MIGRATION_V2.md)
- [Tests, dont ceux à faire sur un iPhone](docs/TESTING.md)
- [Sécurité](SECURITY.md), [contribution](CONTRIBUTING.md), [journal des versions](CHANGELOG.md), [audit de la V1](docs/AUDIT_REPORT.md)

## Licence

AGPL-3.0, voir [LICENSE](LICENSE). Si vous proposez une version modifiée à des utilisateurs par le réseau, vous devez leur donner accès à son code source.
