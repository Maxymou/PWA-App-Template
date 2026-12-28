#!/bin/sh
# Produit la liste des proxys autorisés à annoncer l'adresse du client et le HTTPS.
# TRUSTED_PROXY : adresses ou réseaux séparés par des virgules. Vide : personne n'est cru.
set -eu

output=/tmp/trusted-proxy.conf
geo=""
: > "$output"

for entry in $(printf '%s' "${TRUSTED_PROXY:-}" | tr ',' ' '); do
  if ! printf '%s' "$entry" | grep -Eq '^[0-9a-fA-F.:]+(/[0-9]{1,3})?$'; then
    echo "TRUSTED_PROXY : « $entry » n'est ni une adresse IP ni un réseau CIDR." >&2
    exit 1
  fi
  echo "set_real_ip_from $entry;" >> "$output"
  geo="$geo $entry 1;"
done

cat >> "$output" <<EOF
real_ip_header X-Forwarded-For;
real_ip_recursive on;
geo \$realip_remote_addr \$from_trusted_proxy { default 0;$geo }
EOF
