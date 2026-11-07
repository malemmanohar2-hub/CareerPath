#!/usr/bin/env bash
# CampusHire backup: MySQL dump + uploaded files (the "storage" volume), then prune old backups.
#
# Usage (run on the server, from anywhere):
#   ./scripts/backup.sh                       # backups go to ./backups, newest 14 of each kind are kept
#   BACKUP_DIR=/mnt/backup KEEP=30 ./scripts/backup.sh
#
# Produces, in BACKUP_DIR:
#   campushire-db-<UTC timestamp>.sql.gz        database dump (mysqldump --single-transaction --routines)
#   campushire-storage-<UTC timestamp>.tar.gz   resumes, photos and documents
# Restore both with scripts/restore.sh.
#
# Schedule it daily with cron (crontab -e), e.g. 02:30 every night:
#   30 2 * * * /opt/CampusHire/scripts/backup.sh >> /var/log/campushire-backup.log 2>&1
#
# IMPORTANT: a backup on the same disk does not protect you from losing the server.
# Regularly copy BACKUP_DIR somewhere else (another server, college NAS, cloud bucket).
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_DIR"   # docker compose reads docker-compose.yml and .env from here

BACKUP_DIR="${BACKUP_DIR:-$REPO_DIR/backups}"
KEEP="${KEEP:-14}"
STAMP="$(date -u +%Y%m%d-%H%M%S)"

case "$KEEP" in ''|*[!0-9]*) echo "KEEP must be a whole number" >&2; exit 1 ;; esac
[ "$KEEP" -ge 1 ] || { echo "KEEP must be at least 1" >&2; exit 1; }

umask 077                      # backups contain personal data: owner-only
mkdir -p "$BACKUP_DIR"

DB_FILE="$BACKUP_DIR/campushire-db-$STAMP.sql.gz"
ST_FILE="$BACKUP_DIR/campushire-storage-$STAMP.tar.gz"

cleanup_partial() { rm -f -- "$DB_FILE.part" "$ST_FILE.part"; }
trap cleanup_partial EXIT

echo "[$(date -u +%FT%TZ)] Dumping database..."
# MYSQL_ROOT_PASSWORD is read INSIDE the db container, so it never appears on the host command line.
docker compose exec -T db sh -c \
  'MYSQL_PWD=$MYSQL_ROOT_PASSWORD mysqldump -u root --single-transaction --routines --triggers --events --default-character-set=utf8mb4 campushire' \
  | gzip -9 > "$DB_FILE.part"
gzip -t "$DB_FILE.part"
mv -- "$DB_FILE.part" "$DB_FILE"

echo "[$(date -u +%FT%TZ)] Archiving uploaded files..."
docker compose exec -T backend tar -czf - -C /data/storage . > "$ST_FILE.part"
gzip -t "$ST_FILE.part"
mv -- "$ST_FILE.part" "$ST_FILE"

# Keep the newest $KEEP of each kind (timestamps in the names sort chronologically).
prune() {
  local prefix="$1" suffix="$2"
  ls -1 "$BACKUP_DIR" | grep -E "^${prefix}-[0-9]{8}-[0-9]{6}\.${suffix}\$" | sort -r | tail -n +"$((KEEP + 1))" \
    | while IFS= read -r old; do
        echo "Removing old backup $old"
        rm -f -- "$BACKUP_DIR/$old"
      done
}
prune "campushire-db" "sql\.gz"
prune "campushire-storage" "tar\.gz"

echo "[$(date -u +%FT%TZ)] Done:"
ls -lh "$DB_FILE" "$ST_FILE"
