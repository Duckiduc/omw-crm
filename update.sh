#!/bin/sh
# Updates omw-crm. If anything fails, the previous version and its data come back.
#   ./update.sh [version]
set -eu

FILES="docker-compose.yml init-env.sh update.sh restore.sh docker/backup.sh"
SOURCE=${OMW_SOURCE:-https://raw.githubusercontent.com/Duckiduc/omw-crm}

fail() {
  echo "$1" >&2
  exit 1
}

setting() {
  sed -n "s/^$1=//p" .env
}

latest_version() {
  curl -fsSLI -o /dev/null -w '%{url_effective}' https://github.com/Duckiduc/omw-crm/releases/latest |
    sed -n 's#.*/tag/v##p'
}

go_back() {
  trap '' INT TERM
  echo
  echo "The update failed. Putting version $current and its data back." >&2
  docker compose stop app < /dev/null || true
  for file in $FILES .env; do
    cp -p "$work/old/$file" "$file"
  done
  if docker compose run --rm -T backup sh /scripts/backup.sh restore "$backup" < /dev/null &&
    docker compose up -d --wait --wait-timeout 180 < /dev/null; then
    rm -rf "$work"
    fail "Version $current is running again and nothing was lost."
  fi
  fail "Going back failed too. Your data is safe in backups/$backup. Once the cause is fixed, run: ./restore.sh $backup"
}

main() {
  cd "$(dirname "$0")"
  [ -e .env ] || fail "omw-crm is not installed here."
  current=$(setting OMW_VERSION)
  [ "$current" != local ] || fail "This copy is built from its source code. Update it with: git pull && make prod"
  version=${1:-$(latest_version)}
  version=${version#v}
  [ -n "$version" ] || fail "No published version was found."
  if [ "$version" = "$current" ]; then
    echo "Version $current is already the one running."
    return
  fi

  echo "Updating from $current to $version"
  work=$(mktemp -d "$PWD/.update.XXXXXX")
  trap 'rm -rf "$work"; exit 1' INT TERM
  mkdir -p "$work/new/docker" "$work/old/docker"
  for file in $FILES; do
    if ! curl -fsSL "$SOURCE/v$version/$file" -o "$work/new/$file"; then
      rm -rf "$work"
      fail "Could not download version $version. Nothing was changed."
    fi
    cp -p "$file" "$work/old/$file"
  done
  cp -p .env "$work/old/.env"
  chmod +x "$work"/new/*.sh
  image=$(setting OMW_IMAGE)
  image=${image:-ghcr.io/duckiduc/omw-crm}:$version
  if ! docker image inspect "$image" > /dev/null 2>&1 && ! docker pull "$image" < /dev/null; then
    rm -rf "$work"
    fail "Could not download version $version. Nothing was changed."
  fi

  # Stopped first, so nothing is saved after the backup.
  docker compose stop app < /dev/null
  backup=$(docker compose run --rm -T backup sh /scripts/backup.sh now before-update < /dev/null | sed -n 's/^Backup written: //p')
  if [ -z "$backup" ]; then
    docker compose up -d < /dev/null
    rm -rf "$work"
    fail "The backup failed, so the update was not started. Version $current is running."
  fi
  echo "Backup: backups/$backup"

  trap go_back INT TERM
  for file in $FILES; do
    # Replaced, not overwritten: this script is one of them and is still running.
    mv "$work/new/$file" "$file"
  done
  sed "s/^OMW_VERSION=.*/OMW_VERSION=$version/" "$work/old/.env" > .env
  {
    ./init-env.sh &&
      docker compose run --rm -T app deno run -A src/db/migrate.ts < /dev/null &&
      docker compose up -d --wait --wait-timeout 180 < /dev/null
  } || go_back
  trap - INT TERM
  rm -rf "$work"
  # It keeps the script it started with until it starts again.
  docker compose restart backup < /dev/null
  echo "Version $version is running."
}

main "$@"
