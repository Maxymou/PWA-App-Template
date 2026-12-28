#!/usr/bin/env bash
# Installe (ou retire) la Host API facultative : maintenance depuis la page Système.
# Usage : sudo ./scripts/install-host-api.sh [--uninstall]
#
# À savoir : ce service a accès à Docker, ce qui équivaut à un accès root au serveur.
# N'installez-le que si vous voulez piloter les mises à jour depuis l'interface.
set -Eeuo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

main() {
  [[ "$(id -u)" -eq 0 ]] || die "Ce script doit être lancé avec sudo."
  [[ -f "$ENV_FILE" ]] || die ".env absent : lancez d'abord ./scripts/setup-env.sh"
  [[ "$ROOT_DIR" =~ ^[A-Za-z0-9/._-]+$ ]] || die "Le chemin d'installation contient des caractères non gérés."
  local project service unit env_file
  project="$(project_name)"
  [[ "$project" =~ ^[a-z0-9][a-z0-9_-]*$ ]] || die "DOCKER_PROJECT_NAME invalide."
  service="$project-host-api"
  unit="/etc/systemd/system/$service.service"
  env_file="/etc/$service.env"

  if [[ "${1:-}" == --uninstall ]]; then
    systemctl disable --now "$service" || true
    rm -f "$unit" "$env_file"
    systemctl daemon-reload
    sed -i -E '/^(COMPOSE_FILE|HOST_API_TOKEN|HOST_API_GID|HOST_API_DIR)=/d' "$ENV_FILE"
    info "Host API retirée. Appliquez avec : docker compose up -d"
    return
  fi
  [[ $# -eq 0 ]] || die "Option inconnue : $1" 64

  local node user group token
  node="$(command -v node)" || die "Node.js 22 ou plus récent est nécessaire sur le serveur."
  [[ "$("$node" -p 'Number(process.versions.node.split(".")[0])')" -ge 22 ]] || die "Node.js 22 ou plus récent est nécessaire."
  case "$node" in
    /root/* | /home/*) die "Node.js est installé dans un dossier personnel ($node). Installez-le pour tout le système." ;;
  esac
  getent group docker > /dev/null || die "Le groupe « docker » n'existe pas."

  # Le service agit au nom du propriétaire du dossier, jamais de root.
  user="$(stat -c %U "$ROOT_DIR")"
  if [[ "$user" == root ]]; then
    user=pwa-host
    if ! id "$user" > /dev/null 2>&1; then
      useradd --system --user-group --no-create-home --shell /usr/sbin/nologin "$user"
    fi
    info "Le dossier $ROOT_DIR est attribué au compte $user"
    chown -R "$user:" "$ROOT_DIR"
  fi
  group="$(id -gn "$user")"

  token="$(env_get HOST_API_TOKEN)"
  [[ ${#token} -ge 32 ]] || token="$(random_secret)"
  (umask 077 && printf 'HOST_API_TOKEN=%s\n' "$token" > "$env_file")

  sed -e "s|@PROJECT@|$project|g" -e "s|@USER@|$user|g" -e "s|@GROUP@|$group|g" \
    -e "s|@WORKDIR@|$ROOT_DIR|g" -e "s|@NODE@|$node|g" "$ROOT_DIR/host-tools/host-api.service" > "$unit"

  env_set HOST_API_TOKEN "$token"
  env_set HOST_API_GID "$(id -g "$user")"
  env_set HOST_API_DIR "/run/$service"
  env_set COMPOSE_FILE "docker-compose.yml:docker-compose.host-api.yml"

  systemctl daemon-reload
  systemctl enable "$service"
  systemctl restart "$service"
  info "Host API installée (compte $user). Appliquez avec : docker compose up -d"
}

main "$@"
