# Déploiement

## Prérequis

- Debian ou Ubuntu avec Docker Engine 25 et Compose 2.24, ou plus récents, Git, `curl`.
- Environ 1 Go de mémoire libre pour construire les images et 3 Go de disque.
- **Proxmox** : une VM est le choix le plus isolé. Dans un conteneur LXC, préférez le mode non privilégié et activez `nesting` et `keyctl` (Options → Features).

## Installer

```bash
git clone https://github.com/<vous>/<votre-app>.git && cd <votre-app>
```

```bash
./scripts/setup-env.sh
```

```bash
docker compose up -d --build --wait
```

Le mot de passe initial s'affiche une fois et reste dans `.env` (droits 600). Après la première connexion, vous pouvez vider `ADMIN_PASSWORD`.

## Plusieurs applications sur un serveur

Chacune a son dossier et son `.env`. `DOCKER_PROJECT_NAME`, `FRONTEND_CONTAINER`, `BACKEND_CONTAINER` et `APP_PORT` doivent être différents. Ne changez plus `DOCKER_PROJECT_NAME` ensuite : les volumes portent ce nom, l'application repartirait vide.

## Nginx Proxy Manager et HTTPS

Dans NPM, créez un _Proxy Host_ : votre domaine, schéma `http`, adresse du serveur, port `APP_PORT`. Dans l'onglet SSL, demandez un certificat, puis activez _Force SSL_ et _HSTS_.

Dans `.env` :

```ini
PUBLIC_URL=https://app.exemple.fr
TRUSTED_PROXY=192.168.1.10
```

- `PUBLIC_URL` rend le cookie de session `Secure` et restreint les requêtes à cette origine. L'accès en HTTP par l'adresse IP ne permettra plus de se connecter.
- `TRUSTED_PROXY` est l'adresse de NPM **vue par ce serveur**. Sans elle, tous les visiteurs semblent venir de la même adresse et partagent les mêmes limites de connexion.

Si NPM tourne dans Docker sur la même machine, les requêtes arrivent de la passerelle du réseau de l'application :

```bash
docker network inspect <projet>_public --format '{{(index .IPAM.Config 0).Gateway}}'
```

Appliquez, puis contrôlez :

```bash
docker compose up -d --wait
```

```bash
./scripts/check-config.sh
```

L'adresse affichée dans Paramètres → Appareils connectés doit être la vôtre, pas celle du proxy. L'installation de la PWA demande HTTPS (`localhost` excepté).

## Pare-feu

Ne publiez `APP_PORT` que vers NPM. Attention : Docker contourne `ufw` pour les ports publiés. Si NPM est sur la même machine, `APP_BIND` peut recevoir l'adresse d'une interface interne.

## Host API (facultatif)

Elle permet de mettre à jour, sauvegarder, redémarrer et lire les journaux depuis la page Système. **Sans elle, tout fonctionne** et ces opérations se font avec les scripts.

> Ce service accède à Docker, ce qui équivaut à un accès `root` au serveur. Un administrateur de l'application dont le compte serait volé pourrait lancer ces opérations, et elles seules. N'activez pas la Host API si vous n'en avez pas besoin.

Il faut Node.js 22 ou plus récent installé pour tout le système :

```bash
sudo ./scripts/install-host-api.sh
```

```bash
docker compose up -d
```

Le service écoute sur un socket Unix, sans port réseau, sous le compte propriétaire du dossier (ou un compte `pwa-host` dédié si le dossier est à `root`, qui lui est alors attribué). Pour le retirer :

```bash
sudo ./scripts/install-host-api.sh --uninstall
```

Journaux : `journalctl -u <projet>-host-api`.

## En cas de problème

| Symptôme                                    | Piste                                                                                  |
| ------------------------------------------- | -------------------------------------------------------------------------------------- |
| Le backend redémarre en boucle              | `docker compose logs backend` : une configuration invalide est expliquée ligne à ligne |
| « Requête refusée : origine non autorisée » | `PUBLIC_URL` ne correspond pas à l'adresse du navigateur                               |
| La connexion ne tient pas                   | Accès en HTTP alors que `PUBLIC_URL` est en HTTPS                                      |
| « Trop de tentatives » pour tout le monde   | `TRUSTED_PROXY` absent ou faux                                                         |
| Host API « Injoignable »                    | `systemctl status <projet>-host-api`                                                   |
