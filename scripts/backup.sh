#!/usr/bin/env bash
# ============================================================================
# e-Kephale — sauvegarde PostgreSQL + MinIO
#
#   ./scripts/backup.sh
#
# Produit un dossier horodaté dans backups/ (ou $BACKUP_ROOT) contenant :
#   postgres.dump   archive pg_dump au format custom (rôle applicatif)
#   minio/<bucket>  copie complète du bucket privé
#   SHA256SUMS      empreintes de tous les fichiers
#   manifest.txt    métadonnées de la sauvegarde
#
# Variables optionnelles :
#   BACKUP_ROOT             dossier racine des sauvegardes (défaut : ./backups)
#   BACKUP_RETENTION_DAYS   purge des sauvegardes plus anciennes (défaut : 14)
#
# Prérequis : stack Docker démarrée (postgres, minio) et accès à `docker compose`.
# Les sauvegardes doivent ensuite être copiées hors serveur et chiffrées.
# ============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

BACKUP_ROOT="${BACKUP_ROOT:-$PROJECT_DIR/backups}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_DIR="$BACKUP_ROOT/$TIMESTAMP"

if [[ ! -f .env ]]; then
  echo "ERREUR : fichier .env introuvable dans $PROJECT_DIR" >&2
  exit 1
fi

if ! [[ "$BACKUP_RETENTION_DAYS" =~ ^[0-9]+$ ]]; then
  echo "ERREUR : BACKUP_RETENTION_DAYS doit être un entier (reçu : $BACKUP_RETENTION_DAYS)" >&2
  exit 1
fi

for service in postgres minio; do
  if ! docker compose ps --status running --services | grep -qx "$service"; then
    echo "ERREUR : le service '$service' n'est pas démarré (docker compose up -d)." >&2
    exit 1
  fi
done

umask 077
mkdir -p "$BACKUP_DIR/minio"

echo "→ Sauvegarde PostgreSQL…"
docker compose exec -T postgres sh -c \
  'PGPASSWORD="$POSTGRES_APP_PASSWORD" pg_dump -U "$POSTGRES_APP_USER" -d "$POSTGRES_DB" -Fc --no-owner --no-privileges' \
  > "$BACKUP_DIR/postgres.dump"

if [[ ! -s "$BACKUP_DIR/postgres.dump" ]]; then
  echo "ERREUR : l'archive PostgreSQL est vide." >&2
  rm -rf "$BACKUP_DIR"
  exit 1
fi

# Vérifie que l'archive est lisible avant de considérer la sauvegarde comme valide.
docker compose exec -T postgres pg_restore --list < "$BACKUP_DIR/postgres.dump" > /dev/null

echo "→ Sauvegarde MinIO…"
docker compose run --rm --no-deps -T \
  --user "$(id -u):$(id -g)" \
  -v "$BACKUP_DIR/minio:/backup" \
  --entrypoint /bin/sh \
  minio-init -c '
    set -eu
    mkdir -p /tmp/.mc /backup/"$S3_BUCKET"
    mc alias set backup http://minio:9000 "$S3_ACCESS_KEY_ID" "$S3_SECRET_ACCESS_KEY" >/dev/null
    mc mirror --overwrite "backup/$S3_BUCKET" /backup/"$S3_BUCKET"
  '

echo "→ Empreintes et manifeste…"
hash_file() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print $1}'
  else
    shasum -a 256 "$1" | awk '{print $1}'
  fi
}

(
  cd "$BACKUP_DIR"
  find . -type f ! -name SHA256SUMS -print | LC_ALL=C sort | while IFS= read -r file; do
    printf '%s  %s\n' "$(hash_file "$file")" "$file"
  done
) > "$BACKUP_DIR/SHA256SUMS"

{
  echo "created_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "hostname=$(hostname)"
  if [[ -n "${GITHUB_SHA:-}" ]]; then
    echo "git_commit=$GITHUB_SHA"
  elif command -v git >/dev/null 2>&1 && git rev-parse --git-dir >/dev/null 2>&1; then
    echo "git_commit=$(git rev-parse HEAD 2>/dev/null || echo unknown)"
  fi
  echo "postgres_bytes=$(wc -c < "$BACKUP_DIR/postgres.dump" | tr -d ' ')"
  echo "minio_files=$(find "$BACKUP_DIR/minio" -type f | wc -l | tr -d ' ')"
  echo "retention_days=$BACKUP_RETENTION_DAYS"
} > "$BACKUP_DIR/manifest.txt"

if [[ "$BACKUP_RETENTION_DAYS" -gt 0 ]]; then
  echo "→ Purge des sauvegardes de plus de ${BACKUP_RETENTION_DAYS} jours…"
  find "$BACKUP_ROOT" -mindepth 1 -maxdepth 1 -type d -name '20*T*Z' \
    -mtime +"$BACKUP_RETENTION_DAYS" -print -exec rm -rf {} +
fi

echo "✓ Sauvegarde terminée : $BACKUP_DIR"
echo "  Pensez à la copier hors serveur (rclone/rsync) et à la chiffrer."
