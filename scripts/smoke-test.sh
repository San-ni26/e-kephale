#!/usr/bin/env bash
# ============================================================================
# e-Kephale — test de fumée post-déploiement
#
#   ./scripts/smoke-test.sh [URL]           # défaut : APP_URL de .env
#   CURL_INSECURE=1 ./scripts/smoke-test.sh # certificat local auto-signé
# ============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

if [[ $# -ge 1 ]]; then
  BASE_URL="$1"
elif [[ -f .env ]]; then
  BASE_URL="$(grep -E '^APP_URL=' .env | tail -n 1 | cut -d= -f2- || true)"
  BASE_URL="${BASE_URL:-http://localhost}"
else
  BASE_URL="http://localhost"
fi
BASE_URL="${BASE_URL%/}"

CURL_OPTS=(-sS --max-time 10)
if [[ "${CURL_INSECURE:-0}" == "1" ]]; then
  CURL_OPTS+=(-k)
fi

failed=0

check_status() {
  local path="$1"
  local pattern="$2"
  local code
  code="$(curl "${CURL_OPTS[@]}" -o /dev/null -w '%{http_code}' "$BASE_URL$path" || true)"
  if [[ "$code" =~ $pattern ]]; then
    echo "  ✓ $path → $code"
  else
    echo "  ✗ $path → $code (attendu : $pattern)" >&2
    failed=1
  fi
}

echo "Test de fumée — $BASE_URL"

health="$(curl "${CURL_OPTS[@]}" "$BASE_URL/api/health" || true)"
if [[ "$health" == *'"status":"ok"'* ]]; then
  echo "  ✓ /api/health → status ok"
else
  echo "  ✗ /api/health → réponse inattendue : $health" >&2
  failed=1
fi

check_status "/connexion" "^(200)$"
check_status "/manifest.webmanifest" "^(200)$"
check_status "/" "^(301|302|303|307|308)$"

if (( failed > 0 )); then
  echo "✗ Test de fumée en échec." >&2
  exit 1
fi
echo "✓ Test de fumée réussi."
