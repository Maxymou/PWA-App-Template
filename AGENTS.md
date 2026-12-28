# Consignes pour les agents de code

Template de PWA auto-hébergée. Monorepo npm : `backend/` (Express 5, SQLite), `frontend/` (React 19, Vite). Réponses, interface, commentaires et documentation en **français**.

## Commandes

| But                     | Commande                                                          |
| ----------------------- | ----------------------------------------------------------------- |
| Développer              | `npm run dev` (http://localhost:5173, admin / admin-dev)          |
| Formater                | `npm run format`                                                  |
| Tout vérifier           | `npm run check`                                                   |
| Un seul fichier de test | `npx vitest run test/auth.test.ts` dans `backend/` ou `frontend/` |
| Scripts et Host API     | `npm run test:tools`                                              |
| Navigateur              | `npm run build && npm run test:e2e`                               |

Une tâche est terminée quand `npm run check` passe. Ajoutez `test:e2e` si l'interface change.

## Où écrire

- Fonction métier : un module dans `backend/src/modules/<id>/` **et** `frontend/src/features/<id>/`, déclaré dans `backend/src/modules/index.ts` et `frontend/src/features/modules.ts`. Copier `notes`. Guide : `docs/CREATE_NEW_APP.md`.
- Identité par défaut : `app.config.json`, nulle part ailleurs.
- Couleurs et espacements : `frontend/src/styles/tokens.css`.
- Variable d'environnement : `backend/src/config/env.ts`, `docker-compose.yml` **et** `.env.example`.

## Règles techniques

- Node exécute le TypeScript du backend sans build : pas d'`enum`, de `namespace` ni de propriété de constructeur ; imports avec extension `.ts`.
- `node:sqlite` n'est importé que dans `backend/src/db/database.ts`.
- Ne jamais modifier une migration existante, en ajouter une.
- Appels HTTP du frontend par `lib/api.ts` seulement ; données distantes avec `useResource` et `<Resource>`.
- La CSP interdit les styles et scripts intégrés : pas d'attribut `style` dans le HTML, pas de ressource externe.

## Règles de sécurité

- Valider toute entrée avec `parseInput` et `z.strictObject` ; SQL toujours paramétré.
- Filtrer les données par `user_id`. Répondre 404, et non 403, pour l'objet d'autrui.
- Droits vérifiés côté API : `requireAdmin`, et `requireElevation` pour une action sensible.
- Ne jamais journaliser ni versionner de secret, ne jamais lire `.env` pour l'afficher.
- La Host API n'exécute que des commandes fixes : ne pas lui transmettre de valeur reçue.
- Ne pas affaiblir CSP, cookies, CSRF ou droits des conteneurs pour faire passer un test.

## À ne pas faire sans accord

Ajouter un service externe, supprimer des données, changer le format d'une sauvegarde, fusionner dans `main`, déployer. `scripts/update.sh` ne doit jamais écraser une modification locale ni réinitialiser une application.

Pour aller plus loin : `docs/ARCHITECTURE.md`, `docs/DESIGN_SYSTEM.md`, `docs/TESTING.md`, `SECURITY.md`.
