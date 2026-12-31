#!/usr/bin/env bash
# ============================================================================
# e-Kephale — contrôle de l'environnement avant mise en production
#
#   ./scripts/check-production-env.sh
#   ENV_FILE=.env.prod ./scripts/check-production-env.sh
#
# Vérifie que le fichier d'environnement ne contient plus de valeurs de
# démonstration, que les secrets sont assez longs et que le domaine est réel.
# Sort en erreur (code 1) si un blocage est détecté.
# ============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

ENV_FILE="${ENV_FILE:-$PROJECT_DIR/.env}"
errors=0
warnings=0

fail() {
  echo "  ✗ $*" >&2
  errors=$((errors + 1))
}

warn() {
  echo "  ! $*" >&2
  warnings=$((warnings + 1))
}

ok() {
  echo "  ✓ $*"
}

get() {
  local key="$1"
  local line
  line="$(grep -E "^${key}=" "$ENV_FILE" | tail -n 1 || true)"
  [[ -n "$line" ]] || return 0
  local value="${line#*=}"
  value="${value%$'\r'}"
  if [[ "$value" == \"*\" || "$value" == \'*\' ]]; then
    value="${value:1:${#value}-2}"
  fi
  printf '%s' "$value"
}

check_min_length() {
  local key="$1"
  local min="$2"
  local value
  value="$(get "$key")"
  if [[ -z "$value" ]]; then
    fail "$key est manquant."
  elif [[ ${#value} -lt $min ]]; then
    fail "$key est trop court (${#value} caractères, minimum $min)."
  else
    ok "$key défini (${#value} caractères)."
  fi
}

if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERREUR : fichier d'environnement introuvable : $ENV_FILE" >&2
  exit 1
fi

echo "Contrôle de production — $ENV_FILE"

if grep -q "CHANGE_ME" "$ENV_FILE"; then
  keys="$(grep "CHANGE_ME" "$ENV_FILE" | cut -d= -f1 | tr '\n' ' ')"
  fail "Valeurs CHANGE_ME encore présentes : $keys"
else
  ok "Aucune valeur CHANGE_ME."
fi

if [[ "$(get NODE_ENV)" == "production" ]]; then
  ok "NODE_ENV=production."
else
  fail "NODE_ENV doit valoir production (actuel : '$(get NODE_ENV)')."
fi

APP_DOMAIN="$(get APP_DOMAIN)"
if [[ -z "$APP_DOMAIN" || "$APP_DOMAIN" == "localhost" || "$APP_DOMAIN" == *"example"* ]]; then
  fail "APP_DOMAIN doit être le domaine réel (actuel : '$APP_DOMAIN')."
else
  ok "APP_DOMAIN=$APP_DOMAIN."
fi

APP_URL="$(get APP_URL)"
if [[ "$APP_URL" != https://* ]]; then
  fail "APP_URL doit utiliser HTTPS (actuel : '$APP_URL')."
else
  ok "APP_URL=$APP_URL."
fi

NEXT_PUBLIC_APP_URL="$(get NEXT_PUBLIC_APP_URL)"
if [[ "$NEXT_PUBLIC_APP_URL" != https://* ]]; then
  fail "NEXT_PUBLIC_APP_URL doit utiliser HTTPS (actuel : '$NEXT_PUBLIC_APP_URL')."
elif [[ "$NEXT_PUBLIC_APP_URL" != "$APP_URL" ]]; then
  warn "NEXT_PUBLIC_APP_URL ($NEXT_PUBLIC_APP_URL) diffère de APP_URL ($APP_URL)."
else
  ok "NEXT_PUBLIC_APP_URL cohérent."
fi

NEXT_PUBLIC_S3_ENDPOINT="$(get NEXT_PUBLIC_S3_ENDPOINT)"
if [[ -n "$NEXT_PUBLIC_S3_ENDPOINT" && "$NEXT_PUBLIC_S3_ENDPOINT" != https://* ]]; then
  warn "NEXT_PUBLIC_S3_ENDPOINT n'utilise pas HTTPS ($NEXT_PUBLIC_S3_ENDPOINT) — vérifiez la CSP."
fi

check_min_length "POSTGRES_PASSWORD" 16
check_min_length "POSTGRES_APP_PASSWORD" 16
check_min_length "REDIS_PASSWORD" 16
check_min_length "MINIO_ROOT_PASSWORD" 16
check_min_length "S3_SECRET_ACCESS_KEY" 16
check_min_length "SESSION_SECRET" 32

if [[ "$(get POSTGRES_USER)" == "$(get POSTGRES_APP_USER)" ]]; then
  warn "POSTGRES_USER et POSTGRES_APP_USER sont identiques : le rôle applicatif devrait être distinct de l'admin."
fi
if [[ "$(get MINIO_ROOT_USER)" == "$(get S3_ACCESS_KEY_ID)" ]]; then
  warn "MINIO_ROOT_USER et S3_ACCESS_KEY_ID sont identiques : utilisez l'utilisateur applicatif dédié."
fi

if [[ "$(get ALLOW_PRODUCTION_SEED)" == "true" ]]; then
  warn "ALLOW_PRODUCTION_SEED=true : le seed de démonstration est autorisé sur cette base."
fi

OSRM_BASE_URL="$(get OSRM_BASE_URL)"
if [[ "$OSRM_BASE_URL" == *"router.project-osrm.org"* ]]; then
  warn "OSRM_BASE_URL pointe vers l'instance publique : hébergez une instance OSRM dédiée avant la montée en charge."
fi

if command -v stat >/dev/null 2>&1; then
  mode="$(stat -c '%a' "$ENV_FILE" 2>/dev/null || stat -f '%Lp' "$ENV_FILE" 2>/dev/null || true)"
  if [[ -n "$mode" && "$mode" != "600" && "$mode" != "400" ]]; then
    warn "Permissions de $ENV_FILE = $mode (recommandé : 600)."
  fi
fi

echo
if (( errors > 0 )); then
  echo "✗ $errors erreur(s), $warnings avertissement(s) — ne pas déployer en l'état." >&2
  exit 1
fi
echo "✓ Aucune erreur ($warnings avertissement(s))."
