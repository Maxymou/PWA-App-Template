#!/usr/bin/env bash
# Crée le fichier .env du serveur avec un mot de passe initial aléatoire.
# Ne remplace jamais un .env existant : une application configurée ne peut pas être réinitialisée.
#
# Usage interactif : ./scripts/setup-env.sh
# Sans question     : ./scripts/setup-env.sh --yes [--port N] [--public-url URL]
#                     [--trusted-proxy IP] [--admin NOM] [--project NOM]
set -Eeuo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

app_id() { sed -n 's/^ *"id": *"\([a-z0-9-]*\)".*/\1/p' "$ROOT_DIR/app.config.json" | head -n 1; }

ask() {
  local variable="$1" question="$2" answer
  [[ -z "$INTERACTIVE" ]] && return
  read -r -p "$question [${!variable}] : " answer
  [[ -z "$answer" ]] || printf -v "$variable" '%s' "$answer"
}

main() {
  [[ ! -e "$ENV_FILE" ]] || die ".env existe déjà : modifiez-le à la main, il ne sera pas remplacé."

  INTERACTIVE=1
  local project port=3000 public_url="" trusted_proxy="" admin=admin
  project="$(app_id)"
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --yes) INTERACTIVE="" ;;
      --port) port="$2"; shift ;;
      --public-url) public_url="$2"; shift ;;
      --trusted-proxy) trusted_proxy="$2"; shift ;;
      --admin) admin="$2"; shift ;;
      --project) project="$2"; shift ;;
      *) die "Option inconnue : $1" 64 ;;
    esac
    shift
  done

  ask project "Nom du projet Docker (conteneurs et volumes)"
  ask port "Port publié"
  ask public_url "Adresse publique, par exemple https://app.exemple.fr (vide si aucune)"
  ask trusted_proxy "Adresse IP de Nginx Proxy Manager vue de ce serveur (vide si aucun)"
  ask admin "Identifiant du premier administrateur"

  [[ "$project" =~ ^[a-z0-9][a-z0-9_-]*$ ]] || die "Nom de projet invalide : minuscules, chiffres, « - » et « _ »."
  [[ "$port" =~ ^[0-9]+$ && "$port" -ge 1 && "$port" -le 65535 ]] || die "Port invalide."
  [[ -z "$public_url" || "$public_url" =~ ^https?://[A-Za-z0-9.:-]+/?$ ]] || die "Adresse publique invalide."
  [[ "$trusted_proxy" =~ ^[0-9a-fA-F.:/,]*$ ]] || die "Adresse de proxy invalide."
  [[ "$admin" =~ ^[a-z0-9][a-z0-9._@-]+$ ]] || die "Identifiant invalide : minuscules, chiffres, « . », « _ », « @ », « - »."

  local password
  password="$(random_secret)"
  password="${password:0:24}"
  umask 077
  cp "$ROOT_DIR/.env.example" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  # Deux applications sur le même nom d'hôte partageraient sinon le même cookie.
  local cookie="${project//-/_}_session"
  sed -i \
    -e "s|^DOCKER_PROJECT_NAME=.*|DOCKER_PROJECT_NAME=$project|" \
    -e "s|^FRONTEND_CONTAINER=.*|FRONTEND_CONTAINER=$project-frontend|" \
    -e "s|^BACKEND_CONTAINER=.*|BACKEND_CONTAINER=$project-backend|" \
    -e "s|^APP_PORT=.*|APP_PORT=$port|" \
    -e "s|^PUBLIC_URL=.*|PUBLIC_URL=$public_url|" \
    -e "s|^TRUSTED_PROXY=.*|TRUSTED_PROXY=$trusted_proxy|" \
    -e "s|^SESSION_COOKIE_NAME=.*|SESSION_COOKIE_NAME=$cookie|" \
    -e "s|^ADMIN_USERNAME=.*|ADMIN_USERNAME=$admin|" \
    -e "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=$password|" \
    "$ENV_FILE"

  cat <<EOF

.env créé. Compte administrateur initial :
  Identifiant   : $admin
  Mot de passe  : $password
Il sera à changer dès la première connexion.

Démarrage :
  docker compose up -d --build --wait
Maintenance depuis l'interface (facultatif, voir docs/DEPLOYMENT.md) :
  sudo ./scripts/install-host-api.sh
EOF
}

main "$@"
