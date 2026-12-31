#!/usr/bin/env bash
# ============================================================================
# e-Kephale — restauration PostgreSQL + MinIO
#
#   ./scripts/restore.sh backups/20260101T020000Z [--yes]
#
# Opération DESTRUCTIVE : écrase la base PostgreSQL et le contenu du bucket S3
# avec les données de la sauvegarde indiquée. L'application est arrêtée
# pendant la restauration puis redémarrée automatiquement.
# ============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

usage() {
  echo "Usage : $0 <dossier-de-sauvegarde> [--yes]" >&2
}

if [[ $# -lt 1 ]]; then
  usage
  exit 1
fi

BACKUP_DIR="$(cd "$1" && pwd)"
shift

ASSUME_YES=false
for arg in "$@"; do
  case "$arg" in
    --yes|-y) ASSUME_YES=true ;;
    *)
      echo "Option inconnue : $arg" >&2
      usage
      exit 1
      ;;
  esac
done

if [[ ! -s "$BACKUP_DIR/postgres.dump" ]]; then
  echo "ERREUR : $BACKUP_DIR/postgres.dump introuvable ou vide." >&2
  exit 1
fi

if [[ ! -f .env ]]; then
  echo "ERREUR : fichier .env introuvable dans $PROJECT_DIR" >&2
  exit 1
fi

for service in postgres minio; do
  if ! docker compose ps --status running --services | grep -qx "$service"; then
    echo "ERREUR : le service '$service' doit être démarré." >&2
    exit 1
  fi
done

if [[ -f "$BACKUP_DIR/SHA256SUMS" ]]; then
  echo "→ Vérification des empreintes…"
  if command -v sha256sum >/dev/null 2>&1; then
    (cd "$BACKUP_DIR" && sha256sum -c SHA256SUMS > /dev/null)
  else
    (cd "$BACKUP_DIR" && shasum -a 256 -c SHA256SUMS > /dev/null)
  fi
  echo "  Empreintes valides."
fi

echo "ATTENTION : cette opération écrase la base PostgreSQL et le bucket S3."
if [[ "$ASSUME_YES" != true ]]; then
  read -r -p "Tapez 'restore' pour confirmer : " answer
  if [[ "$answer" != "restore" ]]; then
    echo "Restauration annulée."
    exit 1
  fi
fi

APP_WAS_RUNNING="$(docker compose ps --status running --services | grep -x app || true)"
if [[ -n "$APP_WAS_RUNNING" ]]; then
  echo "→ Arrêt de l'application…"
  docker compose stop app >/dev/null
fi

cleanup() {
  if [[ -n "$APP_WAS_RUNNING" ]]; then
    echo "→ Redémarrage de l'application…"
    docker compose start app >/dev/null || true
  fi
}
trap cleanup EXIT

echo "→ Restauration PostgreSQL…"
docker compose exec -T postgres sh -c \
  'PGPASSWORD="$POSTGRES_APP_PASSWORD" pg_restore -U "$POSTGRES_APP_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner --no-privileges --single-transaction' \
  < "$BACKUP_DIR/postgres.dump"

if [[ -d "$BACKUP_DIR/minio" ]]; then
  echo "→ Restauration MinIO…"
  docker compose run --rm --no-deps -T \
    --user "$(id -u):$(id -g)" \
    -v "$BACKUP_DIR/minio:/backup:ro" \
    --entrypoint /bin/sh \
    minio-init -c '
      set -eu
      mkdir -p /tmp/.mc
      mc alias set backup http://minio:9000 "$S3_ACCESS_KEY_ID" "$S3_SECRET_ACCESS_KEY" >/dev/null
      mc mirror --overwrite --remove /backup/"$S3_BUCKET" "backup/$S3_BUCKET"
    '
fi

echo "✓ Restauration terminée."
