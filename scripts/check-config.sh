#!/usr/bin/env bash
# Contrôle la configuration du serveur sans rien démarrer ni modifier.
set -Eeuo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

problems=0
problem() {
  warn "$*"
  problems=$((problems + 1))
}

cd "$ROOT_DIR"
[[ -f "$ENV_FILE" ]] || die ".env absent : lancez ./scripts/setup-env.sh"

permissions="$(stat -c %a "$ENV_FILE")"
[[ "$permissions" =~ 00$ ]] || problem ".env est lisible par d'autres comptes ($permissions) : chmod 600 .env"
if git ls-files --error-unmatch .env > /dev/null 2>&1; then
  problem ".env est versionné : retirez-le avec « git rm --cached .env » et changez ses secrets."
fi
if [[ "$(env_get PUBLIC_URL)" == https:* && -z "$(env_get TRUSTED_PROXY)" ]]; then
  problem "TRUSTED_PROXY est vide : tous les visiteurs partageront les mêmes limites de connexion."
fi
if [[ "$(env_get COOKIE_SECURE)" == false ]]; then
  problem "COOKIE_SECURE=false (souvent hérité de la V1) : supprimez cette ligne, la détection est automatique."
fi
for name in DEV_ADMIN_TOKEN DEV_ALLOWED_TOKEN DEV_HOST_API_URL SESSION_SECRET; do
  [[ -z "$(env_get "$name")" ]] || problem "$name ne sert plus depuis la V2 : vous pouvez supprimer cette ligne."
done
docker compose config --quiet || problem "docker compose refuse la configuration."

[[ "$problems" -eq 0 ]] || die "$problems point(s) à corriger."
info "Configuration correcte."
