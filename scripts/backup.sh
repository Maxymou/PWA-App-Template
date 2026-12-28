#!/usr/bin/env bash
# Sauvegarde la base et les images, sans interrompre l'application.
# Usage : ./scripts/backup.sh        Affiche le chemin de l'archive sur la dernière ligne.
set -Eeuo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

# shellcheck disable=SC2016 # Évalué dans le conteneur, pas ici.
SNAPSHOT_V2='
  umask 077
  dir=/data/.snapshot
  trap "rm -rf $dir" EXIT
  rm -rf $dir && mkdir -m 700 $dir
  node src/cli.ts snapshot $dir/app.db >&2
  node src/cli.ts schema > $dir/schema.txt
  if [ -d /app/runtime/branding ]; then cp -r /app/runtime/branding $dir/branding; fi
  tar -C $dir -czf - .'
# La V1 remplace ses fichiers JSON d'un seul coup : une copie directe est cohérente.
SNAPSHOT_V1='tar -C / -czf - data app/runtime'

in_backend() {
  if backend_running; then docker compose exec -T backend "$@"
  else docker compose run --rm --no-deps -T backend "$@"
  fi
}

main() {
  run_as_owner "$@"
  cd "$ROOT_DIR"
  acquire_lock
  require_docker
  umask 077
  mkdir -p "$BACKUP_DIR"

  local suffix="" script="$SNAPSHOT_V2" expected="./app.db"
  if ! in_backend test -f src/cli.ts 2>/dev/null; then
    suffix="-v1" script="$SNAPSHOT_V1" expected="data/"
  fi

  # Variable globale : le nettoyage de fin s'exécute hors de cette fonction.
  archive="$BACKUP_DIR/$(project_name)-$(date +%Y%m%d-%H%M%S)$suffix.tar.gz"
  trap 'rm -f "$archive.partial"' EXIT
  info "Sauvegarde des données"
  in_backend sh -ec "$script" > "$archive.partial" || die "La sauvegarde a échoué."

  # Une archive illisible ou vide n'est pas une sauvegarde.
  local content
  content="$(tar -tzf "$archive.partial")" || die "L'archive produite est illisible."
  grep -qxF "$expected" <<< "$content" || die "L'archive produite est incomplète."
  mv "$archive.partial" "$archive"

  # Rotation limitée aux archives de cette application.
  local keep
  keep="$(env_get BACKUP_KEEP 10)"
  [[ "$keep" =~ ^[1-9][0-9]*$ ]] || die "BACKUP_KEEP doit être un entier positif."
  find "$BACKUP_DIR" -maxdepth 1 -type f -name "$(project_name)-[0-9]*.tar.gz" | sort -r | tail -n "+$((keep + 1))" |
    while IFS= read -r old; do rm -f -- "$old"; done

  info "Sauvegarde terminée ($(du -h "$archive" | cut -f1))"
  echo "$archive"
}

main "$@"
