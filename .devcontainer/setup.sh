#!/usr/bin/env bash
# Preparação do Codespace (roda uma vez, na criação). Um .env já existente é mantido.
set -euo pipefail

if [ ! -f .env ]; then
  # Endereço público que o Codespaces dá à porta 3000 (ex.: https://nome-3000.app.github.dev).
  if [ -n "${CODESPACE_NAME:-}" ]; then
    app_url="https://${CODESPACE_NAME}-3000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
  else
    app_url="http://localhost:3000"
  fi
  admin_password="$(node -e "console.log(require('crypto').randomBytes(12).toString('base64url') + '7a')")"
  sed -e "s#^APP_URL=.*#APP_URL=${app_url}#" \
      -e "s#^DATABASE_URL=.*#DATABASE_URL=postgres://modumax:modumax@db:5432/modumax#" \
      -e "s#^ADMIN_PASSWORD=.*#ADMIN_PASSWORD=${admin_password}#" \
      .env.example > .env
  chmod 600 .env
  echo "✔ .env criado (APP_URL=${app_url})"
fi

npm ci
npm run setup

cat <<'MSG'

────────────────────────────────────────────────────────────
 Loja pronta. Ela liga sozinha no terminal ao abrir o Codespace.
 Abra a aba PORTS e clique no globo da porta 3000 (Loja Modumax).
 Painel: mesmo endereço + /admin
 E-mail e senha do admin:  grep '^ADMIN_' .env
────────────────────────────────────────────────────────────
MSG
