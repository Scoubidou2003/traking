#!/bin/sh
# Database backup — one compressed pg_dump (custom format), with rotation.
#
# Connection: the standard libpq variables PGHOST, PGPORT, PGUSER, PGPASSWORD,
# PGDATABASE (or DATABASE_URL, passed to pg_dump as-is).
#
#   BACKUP_DIR        where dumps go            (default ./backups)
#   BACKUP_KEEP_DAYS  dumps older are pruned    (default 14)
#   BACKUP_LOOP_HOURS when set, run forever every N hours (used by the
#                     db-backup service of docker-compose.prod.yml)
#   BACKUP_CONTAINER  run pg_dump inside this Postgres container (same version
#                     as the server; credentials from its POSTGRES_* env)
#
# Local dev, every night at 02:30 (crontab -e):
#   30 2 * * * cd /path/to/backend && BACKUP_CONTAINER=hexatrace-postgres ./scripts/db-backup.sh >> backups/backup.log 2>&1
#
# Restore one dump (into an EMPTY database — check the target first):
#   pg_restore --no-owner --dbname "$DATABASE_URL" backups/<file>.dump
#
# Keep a copy off the server too (another disk, object storage): a backup on the
# same machine is lost with the machine.
set -eu

BACKUP_DIR="${BACKUP_DIR:-./backups}"
BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
umask 077
mkdir -p "$BACKUP_DIR"

backup_once() {
  name="${PGDATABASE:-db}-$(date -u +%Y%m%dT%H%M%SZ).dump"
  target="$BACKUP_DIR/$name"
  partial="$target.partial"
  if [ -n "${BACKUP_CONTAINER:-}" ]; then
    name="$BACKUP_CONTAINER-$(date -u +%Y%m%dT%H%M%SZ).dump"
    target="$BACKUP_DIR/$name"
    partial="$target.partial"
    dump() {
      docker exec "$BACKUP_CONTAINER" sh -c \
        'pg_dump --format=custom --no-owner -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$partial"
    }
  elif [ -n "${DATABASE_URL:-}" ]; then
    dump() { pg_dump --format=custom --no-owner --file="$partial" "--dbname=${DATABASE_URL%%\?*}"; }
  else
    dump() { pg_dump --format=custom --no-owner --file="$partial"; }
  fi
  if dump; then
    mv "$partial" "$target"
    echo "$(date -u +%FT%TZ) backup ok: $target ($(du -h "$target" | cut -f1))"
  else
    echo "$(date -u +%FT%TZ) backup FAILED" >&2
    [ -f "$partial" ] && mv "$partial" "$partial.failed"
    return 1
  fi
  # Rotation: only *.dump files of this backup folder, older than the retention.
  find "$BACKUP_DIR" -maxdepth 1 -type f \( -name '*.dump' -o -name '*.partial.failed' \) \
    -mtime +"$BACKUP_KEEP_DAYS" -delete
}

if [ -n "${BACKUP_LOOP_HOURS:-}" ]; then
  while true; do
    backup_once || true
    sleep $((BACKUP_LOOP_HOURS * 3600))
  done
else
  backup_once
fi
