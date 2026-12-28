# Créer une application

## 1. Initialiser

Après **Use this template** et le clonage de votre dépôt :

```bash
npm ci
npm run init
```

Le script demande le nom, l'identifiant technique, le nom court, la description et la couleur. Il met à jour `app.config.json`, les noms des paquets et des conteneurs, puis génère les icônes. Sans question :

```bash
npm run init -- --yes --name "Papoto" --id papoto --color "#7c3aed"
```

Il refuse de s'exécuter sur une application déjà initialisée, et les mises à jour ne l'appellent jamais. Relisez, puis committez.

**Trois niveaux de réglage, sans doublon :**

| Où                                 | Quoi                              | Qui            |
| ---------------------------------- | --------------------------------- | -------------- |
| `app.config.json` (versionné)      | Identité par défaut               | Développeur    |
| Page Personnalisation (base)       | Nom, textes, couleur, logo, icône | Administrateur |
| `.env` (serveur, jamais versionné) | Port, adresse publique, secrets   | Exploitant     |

Pour vos propres icônes par défaut, remplacez les fichiers de `frontend/public/icons/` en gardant leurs noms et leurs tailles.

## 2. Ajouter un module

Un module, c'est deux fichiers déclarés chacun sur une ligne. Le module `notes` sert de modèle : copiez-le, ou retirez-le. Exemple avec « tâches ».

### Backend

`backend/src/modules/tasks/tasks.module.ts` :

```ts
import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { BackendModule } from '../../context.ts';
import { parseInput, trimmed } from '../../lib/validate.ts';
import { currentUser } from '../../middleware/auth.ts';

const taskSchema = z.strictObject({ title: trimmed(120).min(1, 'Titre requis.') });

export const tasksModule: BackendModule = {
  id: 'tasks', // Routes sous /api/tasks, session exigée d'office.
  migrations: [
    {
      id: 'tasks/001-initial',
      sql: `CREATE TABLE tasks (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL
      ) STRICT;`,
    },
  ],
  createRouter({ db }) {
    const router = Router();
    router.get('/', (req, res) => {
      res.json({ tasks: db.all('SELECT id, title FROM tasks WHERE user_id = ?', currentUser(req).id) });
    });
    router.post('/', (req, res) => {
      const { title } = parseInput(taskSchema, req.body);
      const id = crypto.randomUUID();
      db.run('INSERT INTO tasks (id, user_id, title) VALUES (?, ?, ?)', id, currentUser(req).id, title);
      res.status(201).json({ task: { id, title } });
    });
    return router;
  },
};
```

Puis dans `backend/src/modules/index.ts` :

```ts
export const businessModules: BackendModule[] = [notesModule, tasksModule];
```

### Frontend

`frontend/src/features/tasks/tasks.module.ts` :

```ts
import { ListChecks } from 'lucide-react';
import type { FrontendModule } from '../modules.ts';

export const tasksModule: FrontendModule = {
  id: 'tasks',
  path: '/tasks',
  label: 'Tâches',
  description: 'Ce qui reste à faire.',
  icon: ListChecks,
  load: () => import('./TasksPage.tsx'),
};
```

`frontend/src/features/tasks/TasksPage.tsx` :

```tsx
import { api } from '../../lib/api.ts';
import { useResource } from '../../lib/hooks.ts';
import { Card, Page, Resource } from '../../ui/index.ts';

type Task = { id: string; title: string };
const loadTasks = () => api.get<{ tasks: Task[] }>('/tasks').then(({ tasks }) => tasks);

export default function TasksPage() {
  const tasks = useResource(loadTasks);
  return (
    <Page title="Tâches">
      <Resource resource={tasks}>
        {(items) => (
          <Card>
            <ul>
              {items.map((task) => (
                <li key={task.id}>{task.title}</li>
              ))}
            </ul>
          </Card>
        )}
      </Resource>
    </Page>
  );
}
```

Ajoutez `tasksModule` à la liste de `frontend/src/features/modules.ts`. La route, le menu, la barre mobile et la carte d'accueil suivent. `Resource` gère le chargement, l'erreur et le hors-ligne.

### Règles à tenir

- Validez chaque entrée avec un schéma strict, et passez les valeurs en paramètres SQL.
- Filtrez chaque requête sur `user_id` : un utilisateur ne doit pas pouvoir deviner l'existence des données d'un autre.
- Route réservée aux administrateurs : `router.use(requireAdmin)`. Action sensible : ajoutez `requireElevation`, l'interface demandera le mot de passe toute seule.
- Ne modifiez jamais une migration publiée, ajoutez-en une.
- `adminOnly: true` côté frontend masque la page mais ne protège rien : la protection est dans l'API.

### Retirer le module d'exemple

Supprimez `notesModule` des deux listes, les deux dossiers `notes/`, et les tests qui s'en servent (`backend/test`, `frontend/test`, `e2e`). La table `notes` d'une base existante est conservée.

## 3. Appeler une API externe

Le backend n'a pas accès à Internet par défaut. Dans `docker-compose.yml`, donnez-lui `networks: [internal, public]`. Appelez toujours l'API depuis le backend, avec sa clé dans `.env` : la politique de sécurité du navigateur interdit les appels vers d'autres sites.

## 4. Suivre les évolutions du template

Un dépôt issu de **Use this template** n'a pas d'historique commun avec lui. La première fois :

```bash
git remote add template https://github.com/Maxymou/PWA-App-Template.git
```

```bash
git fetch template main
```

```bash
git merge --allow-unrelated-histories template/main
```

Résolvez les conflits (gardez votre `app.config.json`), lancez `npm run check`, puis poussez. Les fusions suivantes n'ont plus besoin de `--allow-unrelated-histories`. Sur vos serveurs, `update.sh` suit **votre** dépôt, jamais celui du template.
