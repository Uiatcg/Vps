#!/usr/bin/env bash
# Idempotently create .env for local Alloy dev.
set -euo pipefail
cd "$(dirname "$0")/.."
touch .env
set_default() {
  local key="$1" val="$2"
  if [ -n "${!key:-}" ]; then val="${!key}"; fi
  if grep -qE "^${key}=.+" .env; then return; fi
  sed -i "/^${key}=/d" .env
  printf '%s=%s\n' "$key" "$val" >> .env
}
set_default DATABASE_URL "postgresql://ryzen:ryzen@127.0.0.1:5432/ryzenpanel"
set_default JWT_SECRET "$(openssl rand -hex 32)"
set_default NEXT_PUBLIC_BASE_URL "http://localhost:8080"
set_default PANEL_URL "http://localhost:8080"
set_default ADMIN_EMAIL "admin@gmail.com"
set_default ADMIN_PASSWORD "admin@@@@"
set_default ADMIN_USERNAME "admin"
set_default IS_ALLOY "${IS_ALLOY:-false}"
