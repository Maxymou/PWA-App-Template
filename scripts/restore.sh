#!/usr/bin/env bash
# Remplace les données actuelles par celles d'une sauvegarde V2.
# Usage : ./scripts/restore.sh <archive> [--yes]
# L'état actuel est sauvegardé avant, et l'archive est vérifiée avant tout remplacement.
set -Eeuo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

# Extrait à côté des données, contrôle la base, puis seulement remplace.
# shellcheck disable=SC2016 # Évalué dans le conteneur, pas ici.
RESTORE='
  umask 077
  dir=/data/.restore
  trap "rm -rf $dir" EXIT
  rm -rf $dir && mkdir -m 700 $dir
  tar -C $dir -xzf -
  node src/cli.ts verify $dir/app.db
  rm -f /data/app.db-wal /data/app.db-shm
  chmod 600 $dir/app.db
  mv $dir/app.db /data/app.db
  rm -rf /app/runtime/branding
  if [ -d $dir/branding ]; then cp -r $dir/branding /app/runtime/branding; fi'

main() {
  local source="${1:-}" answer
  [[ -f "$source" ]] || die "Usage : $0 <archive> [--yes]" 64
  source="$(realpath "$source")"
  run_as_owner "$source" "${@:2}"
  cd "$ROOT_DIR"

  local content unexpected
  content="$(tar -tzf "$source")" || die "Archive illisible."
  grep -qxF ./app.db <<< "$content" || die "Ce n'est pas une sauvegarde V2 (voir docs/BACKUP_RESTORE.md pour la V1)."
  unexpected="$(grep -Ev '^\./(app\.db|schema\.txt|branding/([a-z0-9-]+\.png)?)?$' <<< "$content" || true)"
  [[ -z "$unexpected" ]] || die "L'archive contient des fichiers inattendus."
  # Uniquement des fichiers et des dossiers : ni lien, ni périphérique.
  unexpected="$(tar -tvzf "$source" | grep -v '^[-d]' || true)"
  [[ -z "$unexpected" ]] || die "L'archive contient des liens ou des fichiers spéciaux."

  if [[ "${2:-}" != "--yes" ]]; then
    read -r -p "Remplacer TOUTES les données actuelles par $(basename "$source") ? (oui/non) " answer
    [[ "$answer" == oui ]] || die "Restauration annulée."
  fi
  acquire_lock
  require_docker

  # Copie de travail : la rotation des sauvegardes pourrait supprimer l'archive d'origine.
  # Variable globale : le nettoyage de fin s'exécute hors de cette fonction.
  mkdir -p "$BACKUP_DIR"
  working_copy="$(mktemp "$BACKUP_DIR/.restore.XXXXXX")"
  trap 'rm -f "$working_copy"' EXIT
  cp "$source" "$working_copy"
  if [[ -z "${SKIP_SAFETY_BACKUP:-}" ]]; then "$SCRIPT_DIR/backup.sh" > /dev/null; fi

  info "Arrêt du backend"
  docker compose stop backend
  if ! docker compose run --rm --no-deps -T backend sh -ec "$RESTORE" < "$working_copy"; then
    warn "Restauration refusée, redémarrage avec les données actuelles."
    start_stack || true
    die "La restauration a échoué."
  fi
  info "Redémarrage"
  start_stack || die "Données restaurées, mais l'application ne démarre pas : docker compose logs backend"
  info "Restauration terminée"
}

main "$@"
