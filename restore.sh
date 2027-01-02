#!/bin/sh
# Replaces all data with a backup from the backups folder.
#   ./restore.sh <file> [--yes]
set -eu

main() {
  cd "$(dirname "$0")"
  file=$(basename "${1:-}")
  folder=$(sed -n 's/^BACKUPS_DIR=//p' .env)
  folder=${folder:-./backups}
  if [ -z "$file" ] || [ ! -e "$folder/$file" ]; then
    echo "Which backup? For example: ./restore.sh $(ls "$folder" | tail -n 1)" >&2
    exit 1
  fi
  if [ "${2:-}" != --yes ]; then
    printf 'Everything in the app now is replaced by %s. Type yes to go on: ' "$file"
    read -r answer
    [ "$answer" = yes ] || exit 1
  fi
  docker compose stop app < /dev/null
  docker compose run --rm -T backup sh /scripts/backup.sh restore "$file" < /dev/null
  # The backup may come from an older version.
  docker compose run --rm -T app deno run -A src/db/migrate.ts < /dev/null
  docker compose up -d --wait --wait-timeout 180 < /dev/null
  echo "The app is running with the data of $file."
}

main "$@"
