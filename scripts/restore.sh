#!/usr/bin/env bash
# CampusHire restore: replaces the CURRENT database and uploaded files with a backup.
#
# Usage:
#   ./scripts/restore.sh backups/campushire-db-20250101-023000.sql.gz backups/campushire-storage-20250101-023000.tar.gz
#
# Both files are required (pick the pair with the same timestamp).
# WARNING: everything currently in the database and in the storage volume is DELETED and replaced.
# The website is offline while the restore runs. Practise this on a test server before you need it.
set -euo pipefail

if [ "$#" -ne 2 ]; then
  echo "Usage: $0 <db-backup.sql.gz> <storage-backup.tar.gz>" >&2
  exit 1
fi

# Resolve to absolute paths before changing directory.
DB_FILE="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
ST_FILE="$(cd "$(dirname "$2")" && pwd)/$(basename "$2")"

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_DIR"

[ -f "$DB_FILE" ] || { echo "Not found: $DB_FILE" >&2; exit 1; }
[ -f "$ST_FILE" ] || { echo "Not found: $ST_FILE" >&2; exit 1; }
gzip -t "$DB_FILE" || { echo "Database backup is corrupt: $DB_FILE" >&2; exit 1; }
gzip -t "$ST_FILE" || { echo "Storage backup is corrupt: $ST_FILE" >&2; exit 1; }

echo "=============================================================="
echo "  !!  DANGER: this will ERASE the live CampusHire data  !!"
echo "=============================================================="
echo "  Database : will be DROPPED and replaced by $DB_FILE"
echo "  Files    : storage volume will be EMPTIED and replaced by $ST_FILE"
echo "  The website will be offline during the restore."
echo
read -r -p "Type RESTORE (capital letters) to continue: " answer
if [ "$answer" != "RESTORE" ]; then
  echo "Cancelled. Nothing was changed."
  exit 1
fi

echo "Stopping web and backend..."
docker compose stop web backend

echo "Starting database..."
docker compose up -d --wait db

echo "Recreating the empty database..."
# The application's database user keeps its privileges on the database name, so only the contents are replaced.
docker compose exec -T db sh -c \
  'MYSQL_PWD=$MYSQL_ROOT_PASSWORD mysql -u root -e "DROP DATABASE IF EXISTS campushire; CREATE DATABASE campushire CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"'

echo "Loading database dump..."
gzip -dc "$DB_FILE" | docker compose exec -T db sh -c \
  'MYSQL_PWD=$MYSQL_ROOT_PASSWORD mysql -u root --default-character-set=utf8mb4 campushire'

echo "Restoring uploaded files..."
# A one-off backend container (no web server, no db dependency) with the storage volume mounted.
docker compose run --rm --no-deps -T --entrypoint sh backend -c \
  'find /data/storage -mindepth 1 -delete && tar -xzf - -C /data/storage' < "$ST_FILE"

echo "Starting everything again..."
docker compose up -d

echo "Restore finished. Check: docker compose ps   and open the website."
