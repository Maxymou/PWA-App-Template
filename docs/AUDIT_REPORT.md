# Rapport d'audit — PWA App Template V1

- **Périmètre** : commit `c8384ce` (branche `main`), intégralité du dépôt et de l'historique Git (26 commits).
- **Date** : 28 décembre 2026.
- **Méthode** : lecture complète du code, puis exécution de preuves contre la V1 réelle (backend Node, Host API, Nginx 1.27 en conteneur, `update.sh` avec un faux `docker` et de vrais dépôts Git).
- **Vocabulaire** : « **Confirmé** » = comportement reproduit à l'exécution. « **Lecture** » = établi par lecture du code, sans exploitation démontrée.

Les numéros de ligne renvoient au commit `c8384ce`.

## 1. Diagnostic général

Le socle V1 a de bons réflexes : `scrypt` avec sel, comparaison à temps constant des hachages, jetons de session aléatoires stockés hachés, cookie `HttpOnly`, en-tête anti-CSRF, liste blanche de commandes sans shell, verrou `flock`. En revanche :

- une simple erreur métier peut **rendre toute l'application inutilisable** (S-01) ;
- l'installation par défaut est **ouverte avec `admin` / `admin`** (S-02) ;
- la Host API tourne en `root` et écoute sur **toutes les interfaces** (S-03) ;
- la PWA **n'a pas d'icône valide** et `update.sh` **efface les modifications locales** ;
- il n'y a ni test, ni CI, ni `.gitignore`, ni `.dockerignore`, ni verrouillage des dépendances frontend.

## 2. Sécurité

| ID   | Criticité    | Constat                                                                                                                                                                                                                                                                                                                                                 | Emplacement                                                  | Preuve                                                          |
| ---- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------- |
| S-01 | **Critique** | Verrou de stockage « empoisonné » : après une erreur dans `mutateStore` (identifiant en doublon, dernier admin…), la promesse rejetée est réutilisée pour toujours. `/api/auth/me` et `/login` renvoient ensuite l'erreur pour **tous** les utilisateurs jusqu'au redémarrage, alors que `/health` reste à 200. `mutateCustomization` a le même défaut. | `backend/src/server.js` `mutateStore`, `mutateCustomization` | **Confirmé** : doublon → 409, puis `/me` → 409 et login → 409   |
| S-02 | **Critique** | Sans `.env`, Compose démarre en production avec `admin`/`admin` et un `SESSION_SECRET` public de plus de 32 caractères qui passe la validation.                                                                                                                                                                                                         | `docker-compose.yml:25-38`                                   | **Confirmé** : login 200                                        |
| S-03 | **Élevé**    | La Host API écoute sur toutes les interfaces, en HTTP clair, et peut reconstruire et redémarrer les conteneurs. Le service systemd n'a pas de `User=` : il tourne en `root`.                                                                                                                                                                            | `host-tools/dev-host-api.js:144`, `*.service:6-16`           | **Confirmé** : joignable par l'IP du serveur (401 sans jeton)   |
| S-04 | **Élevé**    | Adresse client fausse derrière Nginx : `trust proxy` n'est pas réglé, `req.ip` vaut l'IP du conteneur frontend. Cinq échecs verrouillent un compte pour **tout le monde**, et il n'y a aucune limite par source.                                                                                                                                        | `server.js` `getClientKey`                                   | Lecture                                                         |
| S-05 | **Élevé**    | XSS stockée possible par SVG : seul le début du fichier est contrôlé, le fichier est servi depuis l'origine de l'application, sans CSP ni `nosniff`. Prérequis : compte admin. Atténuation fortuite : Nginx renvoie 404 sur `/uploads/*.svg` (voir P-02).                                                                                               | `server.js` `looksLikeAllowedImage`, `/uploads`              | **Confirmé** côté backend : `<script>` servi en `image/svg+xml` |
| S-06 | Moyen        | Énumération d'utilisateurs par le temps de réponse : pas de hachage si le compte n'existe pas.                                                                                                                                                                                                                                                          | `server.js` `/api/auth/login`                                | **Confirmé** : 32 ms contre 2,6 ms                              |
| S-07 | Moyen        | Dénis de service : `scryptSync` bloque la boucle d'événements, la table `loginFailures` n'est jamais bornée, aucun rate limiting global.                                                                                                                                                                                                                | `server.js` `hashPassword`, `loginFailures`                  | Lecture                                                         |
| S-08 | Moyen        | Le `DEV_ADMIN_TOKEN` partagé et permanent est conservé dans `sessionStorage`, lisible par tout script de la page.                                                                                                                                                                                                                                       | `DevPage.jsx` `saveToken`                                    | Lecture                                                         |
| S-09 | Moyen        | Comparaisons de jetons avec `!==`, non constantes. L'exploitation à distance n'a **pas** été démontrée.                                                                                                                                                                                                                                                 | `server.js` `requireDevAdmin`, `dev-host-api.js:47`          | Lecture                                                         |
| S-10 | Moyen        | La Host API transmet tout son environnement (`SESSION_SECRET`, `ADMIN_PASSWORD`…) aux commandes ; les sorties et journaux sont renvoyés sans masquage ni limite de taille.                                                                                                                                                                              | `dev-host-api.js:59,70-75`                                   | Lecture                                                         |
| S-11 | Moyen        | Aucune CSP ; `add_header` dans un bloc `location` supprime les en-têtes hérités : `sw.js`, JS et CSS partent sans `nosniff`. Version de Nginx exposée.                                                                                                                                                                                                  | `frontend/nginx.conf:7-11,43-46`                             | **Confirmé**                                                    |
| S-12 | Moyen        | Le cookie n'est `Secure` que si `COOKIE_SECURE=true` (défaut `false`), sans détection du HTTPS ; Nginx écrase `X-Forwarded-Proto` avec `http`.                                                                                                                                                                                                          | `docker-compose.yml:35`, `nginx.conf:19`                     | **Confirmé**                                                    |
| S-13 | Moyen        | Conteneurs en `root`, sans `cap_drop`, `read_only`, `no-new-privileges` ni limites.                                                                                                                                                                                                                                                                     | Dockerfiles, `docker-compose.yml`                            | Lecture                                                         |
| S-14 | Moyen        | Pas de changement de mot de passe par l'utilisateur, pas de changement imposé après réinitialisation, politique limitée à 8 caractères (aucune au premier démarrage).                                                                                                                                                                                   | `server.js`                                                  | Lecture                                                         |
| S-15 | Moyen        | Pas de `.gitignore` alors que la documentation affirme que `.env` n'est pas versionné : un `git add .` publie les secrets.                                                                                                                                                                                                                              | racine                                                       | **Confirmé** (fichier absent)                                   |
| S-16 | Moyen        | Dépendances vulnérables dans le lockfile backend : 3 (1 critique, 1 élevée, 1 modérée), dont `proxy-addr` et `qs`. L'exploitabilité dans ce projet n'a pas été établie.                                                                                                                                                                                 | `backend/package-lock.json`                                  | **Confirmé** (`npm audit`)                                      |
| S-17 | Faible       | `users.json` (hachages, sessions) créé en mode `644`.                                                                                                                                                                                                                                                                                                   | `server.js` `writeStore`                                     | **Confirmé**                                                    |
| S-18 | Faible       | Un cookie malformé produit une erreur 500 ; les messages d'erreurs internes sont renvoyés au client.                                                                                                                                                                                                                                                    | `parseCookies`, gestionnaire d'erreurs                       | **Confirmé**                                                    |
| S-19 | Faible       | `logoUrl` et `pwaIconUrl` acceptent toute chaîne, y compris une URL externe (pistage à la page de connexion).                                                                                                                                                                                                                                           | `validateCustomization`                                      | **Confirmé**                                                    |
| S-20 | Faible       | Les anciennes images téléversées ne sont jamais supprimées.                                                                                                                                                                                                                                                                                             | `handleImageUpload`                                          | **Confirmé**                                                    |

**Vérifié, sans vulnérabilité trouvée** : injection de commande (liste blanche, `shell: false`), traversée de répertoires sur les uploads (nom généré par UUID), SSRF (URL de la Host API non contrôlable par l'utilisateur), fixation de session (jeton neuf à chaque connexion), contrôle du rôle sur `/api/admin/*`, CORS (aucune ouverture). **Historique Git** : aucun secret réel trouvé ; l'ancien `.env.example` ne contenait que des valeurs d'exemple.

## 3. PWA et interface

| ID   | Criticité | Constat                                                                                                                                                                            | Emplacement                                    | Preuve       |
| ---- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------ |
| P-01 | **Élevé** | Les icônes par défaut `/icons/icon-192.png` et `icon-512.png` n'existent pas ; Nginx renvoie `index.html` avec un statut 200. Manifest sans icône valide, logo de connexion cassé. | `server.js:35-36`                              | **Confirmé** |
| P-02 | **Élevé** | La règle Nginx `\.(js\|css\|svg…)$` l'emporte sur `/uploads/` : tout logo SVG téléversé renvoie 404.                                                                               | `nginx.conf:33,43`                             | **Confirmé** |
| P-03 | Moyen     | `sw.js` mis en cache une heure : retarde la détection des nouvelles versions.                                                                                                      | `nginx.conf:43-46`                             | **Confirmé** |
| P-04 | Moyen     | `autoUpdate` sans notification ; `navigateFallback` sans exclusion de `/api`.                                                                                                      | `vite.config.js:23,53`                         | Lecture      |
| P-05 | Moyen     | Hors connexion, l'échec réseau de `/api/auth/me` est traité comme une déconnexion : renvoi vers le login.                                                                          | `hooks/useAuth.js`                             | Lecture      |
| P-06 | Moyen     | Zoom bloqué (`user-scalable=no`) : échec WCAG 1.4.4. Menu masqué mais encore focalisable, modales sans piège de focus.                                                             | `index.html:5`, `App.jsx`, `ConfirmDialog.jsx` | Lecture      |
| P-07 | Faible    | Orientation forcée en portrait, inadaptée à la tablette et à l'ordinateur ; `apple-touch-icon` en SVG, non pris en charge par iOS.                                                 | `vite.config.js:32`, `index.html:12`           | Lecture      |

## 4. Déploiement et mises à jour

| ID   | Criticité | Constat                                                                                                                          | Emplacement                          | Preuve       |
| ---- | --------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ------------ |
| D-01 | **Élevé** | `git reset --hard origin/main` détruit sans avertir toute modification locale.                                                   | `scripts/update.sh:63`               | **Confirmé** |
| D-02 | **Élevé** | Succès annoncé dès que `docker compose up -d` rend la main : ni healthcheck, ni contrôle de version, ni sauvegarde, ni rollback. | `scripts/update.sh:70-73`            | Lecture      |
| D-03 | Moyen     | Un second lancement écrase le statut `running` par `locked` alors que la mise à jour continue.                                   | `scripts/update.sh:40-41`            | **Confirmé** |
| D-04 | Moyen     | `npm install` + `latest`, lockfile backend non copié, lockfile frontend absent : builds non reproductibles.                      | Dockerfiles, `frontend/package.json` | Lecture      |
| D-05 | Faible    | Le mode `force-pwa` supprime `frontend/dist` sur l'hôte, dossier que le build Docker ne produit pas : sans effet.                | `scripts/update.sh:65-68`            | Lecture      |
| D-06 | Faible    | « Redémarrer » exécute `docker compose up -d`, qui ne redémarre rien si la configuration n'a pas changé.                         | `dev-host-api.js:123`                | Lecture      |
| D-07 | Faible    | `.env.example` absent alors que README et scripts le demandent.                                                                  | racine                               | **Confirmé** |

## 5. Architecture et dette technique

- `server.js` : 733 lignes mêlant configuration, persistance, authentification, routes et proxy.
- Stockage JSON : **chaque requête authentifiée réécrit tout le fichier** ; pas de transaction ni de migration de schéma ; une seule session par utilisateur.
- Identité définie trois fois avec des valeurs différentes (`app.config.js`, `server.js`, `AppCustomizationContext.jsx`) : `#A3E635` d'un côté, `#2563eb` de l'autre.
- Trois clients HTTP frontend presque identiques ; page de connexion hors du contexte applicatif.
- Navigation écrite en dur ; ajouter une page impose de modifier quatre fichiers.
- Le « mode admin » n'est qu'un affichage local et n'apporte aucune sécurité.
- Fuite d'identité de l'ancien projet (`PWA_TEST_LAB_WORKDIR`).

## 6. Choix de modernisation

| Sujet            | Décision                                                             | Raison                                                                                                                                                                                       |
| ---------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stockage         | SQLite intégré à Node (`node:sqlite`)                                | Transactions et concurrence sûres, un seul fichier, aucun serveur ni module natif. Le module est au stade _Release candidate_ dans Node 24 et 26 : l'accès est isolé dans `backend/src/db/`. |
| Authentification | Conservée, reconstruite par petits modules                           | Un fournisseur d'identité externe serait une dépendance d'infrastructure ; `scrypt` et des sessions opaques suffisent.                                                                       |
| Jeton DEV        | Remplacé par une ré-authentification par mot de passe                | Supprime un secret partagé et permanent du navigateur.                                                                                                                                       |
| Host API         | Conservée, **facultative et désactivée par défaut**, sur socket Unix | Supprime toute exposition réseau.                                                                                                                                                            |
| TypeScript       | Adopté partout                                                       | Contrats vérifiés, utiles aux agents IA. Node exécute les types nativement : aucun build backend.                                                                                            |
| Interface        | Composants maison + `<dialog>` natif, icônes Lucide                  | Pas de framework d'UI lourd, thème piloté par quelques variables CSS.                                                                                                                        |
| Outils           | Monorepo npm, Biome, Vitest, Playwright                              | Un lockfile, un outil de lint/format.                                                                                                                                                        |

## 7. Impacts de compatibilité

1. Import automatique de `users.json` et `app-config.json` ; les fichiers V1 ne sont jamais modifiés ni supprimés.
2. Les sessions V1 sont invalidées : chacun se reconnecte.
3. `DEV_ADMIN_TOKEN`, `DEV_ALLOWED_TOKEN`, `DEV_HOST_API_URL` et `SESSION_SECRET` ne servent plus.
4. L'ancien service systemd doit être remplacé (manuel).
5. Le SVG n'est plus accepté au téléversement.
6. Les routes `/api/dev/*` deviennent `/api/admin/maintenance/*`.

Procédure : [MIGRATION_V2.md](MIGRATION_V2.md).

## 8. Plan priorisé

1. **Sécurité bloquante** : S-01 à S-05, S-15, S-16.
2. **Intégrité des données et des déploiements** : SQLite, D-01 à D-04, sauvegarde et rollback.
3. **Durcissement** : S-06 à S-14, S-17 à S-20.
4. **PWA** : P-01 à P-07.
5. **Architecture, design system, écrans**.
6. **Initialisation, module d'exemple, tests, CI, documentation**.

## 9. Suivi en V2

État après réalisation. « Test » : comportement couvert par un test automatique. « Docker » : vérifié à la main sur de vrais conteneurs.

| ID          | État    | Correction                                                                                                               | Vérification                                                            |
| ----------- | ------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| S-01        | Corrigé | Transactions SQLite, une erreur métier n'affecte plus les autres requêtes                                                | Test                                                                    |
| S-02        | Corrigé | Mot de passe aléatoire ; démarrage refusé en production s'il est faible ; un compte V1 resté sur `admin` doit le changer | Test, Docker                                                            |
| S-03        | Corrigé | Socket Unix `0660`, compte dédié, service durci et facultatif. Risque résiduel : l'accès à Docker équivaut à `root`      | Test (API). Unité systemd contrôlée par `systemd-analyze`, pas exécutée |
| S-04        | Corrigé | `TRUSTED_PROXY` explicite, limites par adresse et par compte                                                             | Test, Docker                                                            |
| S-05        | Corrigé | Images réencodées en PNG, SVG refusé, CSP stricte                                                                        | Test                                                                    |
| S-06        | Corrigé | Hachage leurre si le compte n'existe pas                                                                                 | Test                                                                    |
| S-07        | Corrigé | `scrypt` asynchrone et limité, compteurs bornés, limite globale                                                          | Test                                                                    |
| S-08        | Corrigé | Jeton supprimé, mot de passe redemandé pour 10 minutes                                                                   | Test                                                                    |
| S-09        | Corrigé | Comparaison d'empreintes à temps constant                                                                                | Lecture                                                                 |
| S-10        | Corrigé | Environnement filtré, secrets masqués, sortie bornée                                                                     | Test                                                                    |
| S-11        | Corrigé | En-têtes sur toutes les réponses                                                                                         | Test, Docker                                                            |
| S-12        | Corrigé | `Secure` et `__Host-` automatiques en HTTPS                                                                              | Test, Docker                                                            |
| S-13        | Corrigé | Non-root, lecture seule, aucune capacité                                                                                 | Docker                                                                  |
| S-14        | Corrigé | Changement par l'utilisateur, imposé après réinitialisation, 12 caractères                                               | Test                                                                    |
| S-15        | Corrigé | `.gitignore`, gitleaks en CI                                                                                             | Exécuté                                                                 |
| S-16        | Corrigé | `npm audit` : 0 vulnérabilité                                                                                            | Exécuté                                                                 |
| S-17 à S-20 | Corrigé | Base en `600`, cookie malformé ignoré, URL d'image non modifiable, anciennes images supprimées                           | Test                                                                    |
| P-01 à P-05 | Corrigé | Icônes PNG et maskable, `sw.js` jamais mis en cache, mise à jour consentie, écran hors connexion                         | Test                                                                    |
| P-06, P-07  | Corrigé | Zoom libre, dialogues natifs, orientation libre, icône iOS en PNG                                                        | Test. Rendu sur iPhone réel **non vérifié**                             |
| D-01 à D-07 | Corrigé | `update.sh` réécrit, versions verrouillées, `.env.example`                                                               | Test, Docker                                                            |

Trouvés et corrigés pendant la V2 : `Origin: null` accepté par l'anti-CSRF sans `PUBLIC_URL` ; version plantant juste après son démarrage déclarée saine par la mise à jour ; image Nginx initialement retenue avec quatre failles critiques.

**Restant connu (28 décembre 2026)** : trois failles élevées de `busybox` dans les images Alpine, corrigées en amont mais pas encore dans les images de base publiées. Elles visent le client FTP de `wget`, un serveur HTTP et l'analyse de scripts shell, que l'application n'expose pas. La reconstruction avec une image de base plus récente les corrigera.
