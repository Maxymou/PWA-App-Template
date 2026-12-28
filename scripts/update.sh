#!/usr/bin/env bash
# Met à jour l'application : sauvegarde, construction, bascule, vérification, et retour
# automatique à la version précédente en cas d'échec.
#
#   ./scripts/update.sh                 Installe la dernière version
#   ./scripts/update.sh --check         Compare seulement, ne modifie rien
#   ./scripts/update.sh --ref v2.1.0    Installe une version précise (étiquette ou commit)
#   ./scripts/update.sh --rebuild       Reconstruit même si la version est déjà installée
#   ./scripts/update.sh --rollback      Revient à la version précédente
#
# Codes de sortie : 0 réussite, 1 échec sans changement, 2 intervention nécessaire,
# 3 échec suivi d'un retour réussi à la version précédente, 64 usage, 75 déjà en cours.
#
# Ce script n'initialise jamais l'application : .env, volumes et personnalisation sont conservés.
set -Eeuo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

STATUS_FILE="$RUNTIME_DIR/update-status.json"
PREVIOUS_FILE="$RUNTIME_DIR/previous-release"
SERVICES=(frontend backend)
STABILITY_DELAY="${STABILITY_DELAY:-10}"
FROM="" TO="" SWITCHED="" BACKUP=""

# Les messages sont écrits par ce script : ni guillemet double, ni barre oblique inverse.
write_status() {
  mkdir -p "$RUNTIME_DIR"
  printf '{"state":"%s","message":"%s","from":"%s","to":"%s","updatedAt":"%s"}\n' \
    "$1" "$2" "$FROM" "$TO" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$STATUS_FILE.tmp"
  mv "$STATUS_FILE.tmp" "$STATUS_FILE"
}

fail() {
  write_status failed "$1"
  die "$1" "${2:-1}"
}

image() { printf '%s-%s:%s' "$(project_name)" "$1" "$2"; }

retag() {
  local service
  for service in "${SERVICES[@]}"; do
    if docker image inspect "$(image "$service" "$1")" > /dev/null 2>&1; then
      docker tag "$(image "$service" "$1")" "$(image "$service" "$2")"
    fi
  done
}

resolve_target() {
  local ref="$1" channel branch
  channel="$(env_get UPDATE_CHANNEL branch)"
  branch="$(env_get UPDATE_BRANCH main)"
  git check-ref-format --branch "$branch" > /dev/null || die "UPDATE_BRANCH invalide."
  git fetch --quiet --tags origin "+refs/heads/$branch:refs/remotes/origin/$branch" ||
    die "Impossible de joindre le dépôt distant."

  if [[ -z "$ref" ]]; then
    case "$channel" in
      branch) ref="refs/remotes/origin/$branch" ;;
      release)
        ref="$(git tag --list 'v*' --sort=-v:refname | awk '/^v[0-9]+\.[0-9]+\.[0-9]+$/ && !found++')"
        [[ -n "$ref" ]] || die "Aucune étiquette de version vX.Y.Z n'a été trouvée."
        ;;
      *) die "UPDATE_CHANNEL doit valoir « branch » ou « release »." ;;
    esac
  fi
  [[ "$ref" != -* ]] || die "Référence invalide." 64
  TO="$(git rev-parse --verify --quiet "$ref^{commit}")" || die "Version introuvable : $ref"
  TARGET_REF="$ref"
}

verify_signature() {
  [[ "$(env_get UPDATE_REQUIRE_SIGNATURE false)" == true ]] || return 0
  if [[ "$(git cat-file -t "$TARGET_REF")" == tag ]]; then
    git verify-tag "$TARGET_REF" || die "Signature de l'étiquette invalide : mise à jour refusée."
  else
    git verify-commit "$TO" || die "Signature du commit invalide : mise à jour refusée."
  fi
}

running_revision() { docker compose exec -T backend printenv APP_REVISION 2> /dev/null | tr -d '\r' || true; }

container_starts() {
  local ids
  mapfile -t ids < <(docker compose ps -q "${SERVICES[@]}")
  docker inspect --format '{{.Id}} {{.RestartCount}} {{.State.StartedAt}}' "${ids[@]}"
}

# La réussite de Docker ne suffit pas. Une version est en service quand la bonne révision
# tourne, qu'elle ne redémarre pas en boucle et qu'elle répond par le port publié.
verify_release() {
  local expected="$1" running starts bind port
  running="$(running_revision)"
  if [[ "$running" != "$expected" ]]; then
    warn "Révision en service : $running, attendue : $expected"
    return 1
  fi
  starts="$(container_starts)" || return 1
  sleep "$STABILITY_DELAY"
  if [[ "$(container_starts)" != "$starts" ]]; then
    warn "Un conteneur redémarre en boucle."
    return 1
  fi
  port="$(env_get APP_PORT 3000)"
  bind="$(env_get APP_BIND 0.0.0.0)"
  [[ "$bind" == 0.0.0.0 ]] && bind=127.0.0.1
  curl --fail --silent --show-error --max-time 10 --retry 5 --retry-delay 1 --retry-all-errors \
    --noproxy '*' --output /dev/null "http://$bind:$port/health"
}

# Restaure code, images et, si la base a changé de structure, les données d'avant.
return_to() {
  local revision="$1" backup="$2" before="" after=""
  git checkout --quiet "$revision" || return 1
  retag previous local
  if [[ "$backup" == *-v1.tar.gz ]]; then
    # La V1 reprend ses fichiers JSON. La base V2 de l'essai est mise de côté : sans cela, la
    # prochaine migration l'utiliserait et ignorerait les comptes modifiés entre-temps.
    docker compose stop backend || return 1
    # shellcheck disable=SC2016 # Évalué dans le conteneur, pas ici.
    docker compose run --rm --no-deps -T backend sh -ec '
      if [ -f /data/app.db ]; then
        dir="/data/essai-v2-$(date +%Y%m%d-%H%M%S)" && mkdir -m 700 "$dir" && mv /data/app.db* "$dir"/
      fi' || return 1
  elif [[ -n "$backup" ]]; then
    before="$(tar -xzOf "$backup" ./schema.txt 2>/dev/null)" || return 1
    docker compose stop backend || return 1
    after="$(schema_version)" || after="illisible"
    if [[ "$before" != "$after" ]]; then
      info "La structure de la base a changé : restauration de $(basename "$backup")"
      SKIP_SAFETY_BACKUP=1 "$SCRIPT_DIR/restore.sh" "$backup" --yes || return 1
    fi
  fi
  start_stack && verify_release "$REVISION_BEFORE"
}

recover() {
  local reason="$1"
  trap - ERR
  trap '' INT TERM
  warn "$reason"
  if [[ -z "$SWITCHED" ]]; then
    # Les conteneurs n'ont pas été touchés : remettre le code et les images suffit.
    git checkout --quiet "$ORIGINAL_HEAD" && retag previous local
    fail "$reason L'ancienne version est restée en service."
  fi
  info "Retour à la version précédente"
  if return_to "$ORIGINAL_HEAD" "$BACKUP"; then
    write_status rolled-back "$reason La version précédente a été rétablie."
    die "Mise à jour annulée, version précédente rétablie." 3
  fi
  fail "$reason Le retour automatique a échoué : voir docs/UPDATE_AND_ROLLBACK.md." 2
}

rollback() {
  local revision backup
  [[ -f "$PREVIOUS_FILE" ]] || die "Aucune version précédente connue."
  { read -r revision; read -r REVISION_BEFORE; read -r backup; } < "$PREVIOUS_FILE" || true
  [[ -z "$backup" || -f "$backup" ]] || die "Sauvegarde introuvable : $backup"
  FROM="$(git rev-parse HEAD)" TO="$revision"
  write_status running "Retour à la version précédente en cours."
  "$SCRIPT_DIR/backup.sh" > /dev/null
  return_to "$revision" "$backup" || fail "Le retour a échoué : voir docs/UPDATE_AND_ROLLBACK.md." 2
  rm -f "$PREVIOUS_FILE"
  write_status success "Version précédente rétablie à la demande."
  info "Version ${revision:0:12} rétablie"
}

main() {
  local mode=update ref="" rebuild="" original_args=("$@")
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --check) mode=check ;;
      --rollback) mode=rollback ;;
      --rebuild | force-pwa) rebuild=1 ;;
      --ref) ref="${2:-}"; [[ -n "$ref" ]] || die "--ref attend une version." 64; shift ;;
      normal) ;; # Argument de la V1, encore accepté.
      *) die "Option inconnue : $1 (voir l'en-tête du script)." 64 ;;
    esac
    shift
  done

  run_as_owner "${original_args[@]}"
  cd "$ROOT_DIR"
  acquire_lock
  require_docker
  if [[ "$mode" == rollback ]]; then rollback; return; fi

  FROM="$(git rev-parse HEAD)"
  resolve_target "$ref"

  if [[ "$mode" == check ]]; then
    if [[ "$FROM" == "$TO" ]] || { [[ -z "$ref" ]] && git merge-base --is-ancestor "$TO" "$FROM"; }; then
      echo "L'application est à jour (${FROM:0:12})."
    else
      echo "Mise à jour disponible : ${FROM:0:12} → ${TO:0:12}"
      git --no-pager log --no-color --max-count=30 --format='  - %s' "$FROM..$TO"
    fi
    return
  fi

  if [[ -z "$rebuild" && "$FROM" == "$TO" ]]; then
    info "Déjà à jour (${FROM:0:12})."
    return
  fi

  # --- Contrôles : rien n'est encore modifié ---
  if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
    git --no-pager status --short --untracked-files=no
    die "Des fichiers versionnés ont été modifiés sur ce serveur. Validez-les dans Git ou annulez-les."
  fi
  if [[ -z "$ref" ]] && ! git merge-base --is-ancestor "$FROM" "$TO"; then
    die "La version installée ne fait pas partie de l'historique distant. Précisez une version avec --ref."
  fi
  verify_signature
  local free_kb
  free_kb="$(df -Pk "$ROOT_DIR" | awk 'NR == 2 { print $4 }')"
  [[ "$free_kb" -ge 1048576 ]] || die "Moins de 1 Gio libre sur le disque."

  ORIGINAL_HEAD="$(git symbolic-ref --quiet --short HEAD || git rev-parse HEAD)"
  # Une première installation, ou la V1, n'annonce pas de révision.
  REVISION_BEFORE="$(running_revision)"

  info "Mise à jour ${FROM:0:12} → ${TO:0:12}"
  write_status running "Mise à jour en cours."
  # Les sous-shells héritent du piège : seul le processus principal doit réagir.
  trap '[[ $BASH_SUBSHELL -gt 0 ]] || recover "Une étape de la mise à jour a échoué."' ERR
  trap 'recover "La mise à jour a été interrompue."' INT TERM
  if [[ -n "$(docker compose ps -aq backend)" ]]; then
    BACKUP="$("$SCRIPT_DIR/backup.sh")"
  fi

  # --- Construction : l'ancienne version reste en service ---
  retag local previous
  # La branche locale n'avance qu'à la fin, une fois la version vérifiée.
  git checkout --quiet --detach "$TO"
  info "Construction des images"
  APP_REVISION="$TO" docker compose build || recover "La construction des images a échoué."

  # --- Bascule ---
  SWITCHED=1
  info "Démarrage de la nouvelle version"
  start_stack || recover "La nouvelle version ne démarre pas."
  verify_release "$TO" || recover "La nouvelle version ne répond pas correctement."
  trap - ERR INT TERM

  local branch
  branch="$(env_get UPDATE_BRANCH main)"
  if [[ "$TARGET_REF" == refs/remotes/* ]] && ! { git checkout --quiet "$branch" && git merge --quiet --ff-only "$TO"; }; then
    warn "La branche locale $branch a divergé : le code installé reste sur ${TO:0:12}, hors branche."
    git checkout --quiet --detach "$TO"
  fi
  printf '%s\n%s\n%s\n' "$FROM" "$REVISION_BEFORE" "$BACKUP" > "$PREVIOUS_FILE"
  write_status success "Version ${TO:0:12} installée et vérifiée."
  docker image prune --force --filter "label=com.docker.compose.project=$(project_name)" > /dev/null || true
  info "Mise à jour terminée et vérifiée (${TO:0:12})"
}

main "$@"
exit
