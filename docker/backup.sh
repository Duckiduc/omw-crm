#!/bin/sh
# Runs inside the backup container.
#   backup.sh daily            one backup a day, keeping the last KEEP_DAYS
#   backup.sh now [name]       one backup straight away
#   backup.sh restore <file>   replaces the database and the files with a backup
set -eu
umask 077

backup() {
  name="$1-$(date -u +%Y-%m-%d_%H%M%S).tar.gz"
  # Written next to the final file and renamed, so a half-written backup never looks finished.
  if pg_dump -Fc -f /data/database.dump &&
    tar -czf "/backups/$name.partial" -C /data database.dump uploads; then
    # Belongs to whoever owns the folder, so they can copy it without being root.
    chown "$(stat -c %u:%g /backups)" "/backups/$name.partial"
    mv "/backups/$name.partial" "/backups/$name"
    rm -f /data/database.dump
    echo "Backup written: $name"
  else
    rm -f /data/database.dump "/backups/$name.partial"
    echo "The backup failed." >&2
    return 1
  fi
}

# keep <name> <count>: deletes all but the newest ones.
keep() {
  find /backups -maxdepth 1 -name "$1-*.tar.gz" | sort -r | tail -n "+$(($2 + 1))" | while read -r old; do
    rm -f "$old"
  done
}

case "${1:-}" in
  daily)
    while true; do
      if [ ! -e "$(find /backups -maxdepth 1 -name "daily-$(date -u +%Y-%m-%d)_*.tar.gz" | head -n 1)" ]; then
        # After a failure, tries again at the next round.
        backup daily && keep daily "${KEEP_DAYS:-14}" || true
      fi
      sleep 600
    done
    ;;
  now)
    backup "${2:-manual}"
    keep before-update 5
    ;;
  restore)
    file="/backups/$(basename "${2:?Which backup?}")"
    work=$(mktemp -d)
    # Everything is unpacked and read before anything is replaced.
    tar -xzf "$file" -C "$work"
    pg_restore --list "$work/database.dump" > /dev/null
    dropdb --force --if-exists --maintenance-db=postgres "$PGDATABASE"
    createdb --maintenance-db=postgres "$PGDATABASE"
    pg_restore --exit-on-error --no-owner -d "$PGDATABASE" "$work/database.dump"
    find /data/uploads -mindepth 1 -delete
    cp -a "$work/uploads/." /data/uploads/
    rm -rf "$work"
    echo "Restored: $(basename "$file")"
    ;;
  *)
    sed -n '2,5p' "$0" >&2
    exit 1
    ;;
esac
