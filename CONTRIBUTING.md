# Contribuer

```bash
npm ci
```

```bash
npm run dev
```

Node.js 22.22 ou plus récent. Avant une _pull request_ :

```bash
npm run format && npm run check
```

```bash
npm run test:e2e
```

## Règles

- Une _pull request_ par sujet, avec un test qui échoue sans le changement.
- Commits en français au format [Conventional Commits](https://www.conventionalcommits.org/fr/) : `feat(backend): …`, `fix: …`, et `!` pour une rupture.
- Une dépendance de plus doit se justifier. Versions exactes, `package-lock.json` à jour.
- Une migration publiée ne se modifie pas.
- Interface en français, composants de `frontend/src/ui`, couleurs de `tokens.css`.
- Mettez à jour la documentation concernée et `CHANGELOG.md`.

Publier une version : changez `version` dans `package.json`, complétez `CHANGELOG.md`, puis créez une étiquette `vX.Y.Z`, signée de préférence.

Les contributions sont publiées sous la licence AGPL-3.0 du projet.
