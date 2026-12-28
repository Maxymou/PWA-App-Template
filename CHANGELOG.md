# Journal des versions

Format [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), versions [sémantiques](https://semver.org/lang/fr/).

## [2.0.0] - Non publiée

Réécriture complète. Procédure : [docs/MIGRATION_V2.md](docs/MIGRATION_V2.md).

### Ruptures

- Données dans une base SQLite. Import automatique depuis la V1 ; toutes les sessions sont fermées.
- `frontend/app.config.js` devient `app.config.json`.
- `DEV_ADMIN_TOKEN`, `DEV_ALLOWED_TOKEN`, `DEV_HOST_API_URL` et `SESSION_SECRET` sont supprimés.
- La Host API est facultative et passe par un socket Unix. L'ancien service systemd est à retirer.
- `/api/dev/*` devient `/api/admin/maintenance/*`.
- Le SVG n'est plus accepté pour le logo et l'icône.

### Ajouté

- Modules métier déclarés en une ligne, avec un exemple.
- Initialisation d'une application (`npm run init`) et du serveur (`setup-env.sh`).
- Changement de mot de passe, liste des appareils, confirmation des actions sensibles.
- Mise à jour avec sauvegarde, vérification et retour automatique ; choix de la version.
- Sauvegarde et restauration de la base et des images.
- Écran hors connexion, avis de nouvelle version, icônes valides, dont Android et iOS.
- Tests unitaires, d'intégration et de bout en bout, intégration continue, documentation.

### Modifié

- Interface refaite : thèmes clair et sombre, menu repliable, tablette et mobile, WCAG 2.2 AA.
- Images Docker sans privilèges, en lecture seule, backend sans accès à Internet.
- Dépendances à jour et verrouillées.

### Corrigé

- Vingt problèmes de sécurité, sept de PWA et sept de déploiement : [docs/AUDIT_REPORT.md](docs/AUDIT_REPORT.md).

## [1.0.0]

Première version : React, Express, stockage JSON, page DEV.
