# Architecture

```txt
Navigateur ── HTTPS ── Nginx Proxy Manager ── HTTP ── frontend (Nginx, :8080)
                                                        ├── fichiers de la PWA
                                                        └── /api, /branding, manifest ── backend (Express, :3000)
                                                                                           ├── /data/app.db
                                                                                           └── /app/runtime/branding
Facultatif : backend ── socket Unix ── Host API (systemd, sur l'hôte) ── Docker, scripts/
```

Seul le port du frontend est publié. Le backend vit sur un réseau interne, sans accès à Internet.

## Technologies

| Rôle      | Choix                                                     |
| --------- | --------------------------------------------------------- |
| Exécution | Node.js 26 LTS (22.22 minimum), Nginx 1.30                |
| Backend   | Express 5, Zod 4, Helmet, sharp, SQLite intégré à Node    |
| Frontend  | React 19, React Router 8, Vite 8, vite-plugin-pwa, Lucide |
| Outils    | TypeScript 7, Biome 2, Vitest 5, Playwright 1.63          |

Les versions exactes sont dans `package.json` et `package-lock.json`.

## Backend

Node exécute directement le TypeScript : il n'y a pas d'étape de build. Conséquence : ni `enum`, ni `namespace`, et les imports portent l'extension `.ts`.

| Dossier       | Rôle                                                                   |
| ------------- | ---------------------------------------------------------------------- |
| `config/`     | Lecture et validation de l'environnement et de l'identité              |
| `db/`         | Accès SQLite et migrations. Seul endroit qui connaît `node:sqlite`     |
| `middleware/` | Session, droits, anti-CSRF, limites, erreurs                           |
| `modules/`    | Un dossier par domaine. Les modules métier sont listés dans `index.ts` |
| `lib/`        | Fonctions sans état : mots de passe, validation, journal               |

`server.ts` démarre, `bootstrap.ts` prépare la base (migrations, import V1, premier administrateur), `app.ts` assemble les routes. Les dépendances passent par un objet contexte, ce qui permet de tester sans simuler de modules.

Une erreur a toujours la forme `{ error, code, requestId, fields? }`. `requestId` se retrouve dans les journaux, au format JSON.

## Frontend

- `app/` : cadre, routes, navigation, thème. `features/` : un dossier par écran. `ui/` : composants sans logique métier. `lib/` : client HTTP et hooks.
- `lib/api.ts` est le seul client HTTP. Il ajoute l'en-tête anti-CSRF, traite l'expiration de session et rejoue une requête après confirmation du mot de passe.
- Les pages se chargent à la demande.

## Sessions

Le cookie contient un jeton aléatoire dont la base ne garde que l'empreinte SHA-256 : il n'y a donc aucun secret de signature à gérer. Une session expire après 24 h sans activité, ou 7 jours au total. Les actions sensibles demandent de ressaisir le mot de passe, valable 10 minutes.

## PWA

Le service worker met en cache les fichiers de l'interface et les images publiques de l'identité, **jamais** `/api`. Hors connexion, l'application s'ouvre et explique la situation, mais n'affiche aucune donnée. Une nouvelle version attend l'accord de l'utilisateur. Le manifest est produit par le backend, car il dépend de la personnalisation.

## Choix de SQLite

Un fichier, des transactions, aucune administration : adapté à une instance unique. Limites à connaître :

- un seul conteneur backend par base ; pas de répartition de charge ;
- `node:sqlite` est classé _Release candidate_ par Node 26. L'accès est isolé dans `backend/src/db/database.ts` pour pouvoir changer de pilote sans toucher aux modules.

Pour une base externe, remplacez `db/` et les requêtes des modules : c'est un choix d'infrastructure propre à chaque application.
