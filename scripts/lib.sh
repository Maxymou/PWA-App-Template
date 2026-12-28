# shellcheck shell=bash
# Fonctions communes aux scripts d'exploitation. À charger avec « source ».

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# APP_ROOT permet de piloter une application depuis des scripts placés ailleurs (migration V1).
ROOT_DIR="$(cd "${APP_ROOT:-$SCRIPT_DIR/..}" && pwd)"
ENV_FILE="$ROOT_DIR/.env"
BACKUP_DIR="$ROOT_DIR/backups"
RUNTIME_DIR="$ROOT_DIR/runtime"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-180}"

# Les messages vont sur la sortie d'erreur : la sortie standard ne porte que des résultats.
info() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*" >&2; }
warn() { printf '[%s] ATTENTION : %s\n' "$(date +%H:%M:%S)" "$*" >&2; }
die() {
  printf '[%s] ERREUR : %s\n' "$(date +%H:%M:%S)" "$*" >&2
  exit "${2:-1}"
}

# Lit une valeur de .env sans l'exécuter : un « source » lancerait le code qu'il contient.
env_get() {
  local key="$1" default="${2:-}" value=""
  if [[ -f "$ENV_FILE" ]]; then
    value="$(sed -n "s/^${key}=//p" "$ENV_FILE" | tail -n 1 | tr -d '\r')"
    value="${value%\"}"; value="${value#\"}"
    value="${value%\'}"; value="${value#\'}"
  fi
  printf '%s' "${value:-$default}"
}

env_set() {
  local key="$1" value="$2" temp
  temp="$(mktemp "$ENV_FILE.XXXXXX")"
  # Tout sauf les anciennes lignes de cette clé, puis la nouvelle valeur.
  grep -v "^${key}=" "$ENV_FILE" > "$temp" || true
  printf '%s=%s\n' "$key" "$value" >> "$temp"
  # On garde le propriétaire et les droits du fichier d'origine.
  cat "$temp" > "$ENV_FILE"
  rm -f "$temp"
}

random_secret() { od -An -N32 -tx1 /dev/urandom | tr -d ' \n'; }

project_name() { env_get DOCKER_PROJECT_NAME pwa-app-template; }

# Lancé en root sur un dossier appartenant à un autre compte, on reprend ce compte :
# Git refuserait le dépôt, et les fichiers créés ne lui seraient plus accessibles.
run_as_owner() {
  local owner
  owner="$(stat -c %U "$ROOT_DIR")"
  if [[ "$(id -u)" -eq 0 && "$owner" != root && "$owner" != UNKNOWN ]]; then
    exec runuser -u "$owner" -- "$0" "$@"
  fi
}

# Une seule opération à la fois. Le verrou disparaît avec le processus, même tué.
acquire_lock() {
  [[ -n "${PWA_LOCK_HELD:-}" ]] && return 0
  mkdir -p "$RUNTIME_DIR"
  exec 9> "$RUNTIME_DIR/operation.lock"
  flock -n 9 || die "Une autre opération (mise à jour, sauvegarde ou restauration) est en cours." 75
  export PWA_LOCK_HELD=1
}

require_docker() {
  docker compose ps -q > /dev/null || die "Docker Compose ne répond pas, ou ce compte n'y a pas accès."
}

backend_running() { [[ -n "$(docker compose ps -q --status running backend 2>/dev/null)" ]]; }

# Démarre la pile avec les images présentes et attend que tout soit sain.
start_stack() {
  docker compose up -d --no-build --remove-orphans --wait --wait-timeout "$HEALTH_TIMEOUT"
}

schema_version() {
  docker compose run --rm --no-deps -T backend node src/cli.ts schema 2>/dev/null
}
