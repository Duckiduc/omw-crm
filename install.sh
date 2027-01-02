#!/bin/sh
# Installs omw-crm and its database on a server with Docker.
#
#   curl -fsSL https://raw.githubusercontent.com/Duckiduc/omw-crm/main/install.sh | sh -s crm.example.com
#
# With a domain that points to this server, it also sets up HTTPS. Without
# one, the app only opens on this computer, at http://localhost:3002.
# OMW_DIR chooses the folder (./omw-crm) and OMW_VERSION the version (the latest).
set -eu

FILES="docker-compose.yml init-env.sh update.sh restore.sh docker/backup.sh"
SOURCE=${OMW_SOURCE:-https://raw.githubusercontent.com/Duckiduc/omw-crm}

fail() {
  echo "$1" >&2
  exit 1
}

latest_version() {
  # This address leads to the page of the latest release, which ends with its number.
  curl -fsSLI -o /dev/null -w '%{url_effective}' https://github.com/Duckiduc/omw-crm/releases/latest |
    sed -n 's#.*/tag/v##p'
}

# In a function, so the whole script has arrived before any of it runs.
main() {
  domain=${1:-}
  case "$domain" in
    *[!a-zA-Z0-9.-]*) fail "Give only the domain, such as crm.example.com, without https:// or a path." ;;
  esac
  command -v curl > /dev/null || fail "curl is missing. Install it first."
  docker compose version > /dev/null 2>&1 || fail "Docker with Compose is missing. See https://docs.docker.com/engine/install/"
  docker info > /dev/null 2>&1 || fail "Docker doesn't answer. Start it, or run this as a user who may use it (sudo)."

  dir=${OMW_DIR:-omw-crm}
  [ ! -e "$dir/.env" ] || fail "omw-crm is already installed in $dir. To update it: $dir/update.sh"
  version=${OMW_VERSION:-$(latest_version)}
  [ -n "$version" ] || fail "No published version was found."

  echo "Installing omw-crm $version in $dir"
  mkdir -p "$dir/docker" "$dir/backups"
  cd "$dir"
  for file in $FILES; do
    curl -fsSL "$SOURCE/v$version/$file" -o "$file" || fail "Could not download $file."
  done
  chmod +x ./*.sh
  OMW_VERSION=$version ./init-env.sh "$domain"

  # An image that is already here, such as one built on this computer, is used as it is.
  docker image inspect "${OMW_IMAGE:-ghcr.io/duckiduc/omw-crm}:$version" > /dev/null 2>&1 ||
    docker compose pull app < /dev/null
  docker compose run --rm -T app deno run -A src/db/migrate.ts < /dev/null ||
    fail "The database could not be prepared. See: cd $dir && docker compose logs db"
  docker compose up -d --wait --wait-timeout 180 < /dev/null ||
    fail "The app did not start. See: cd $dir && docker compose logs"

  url=$(sed -n 's/^APP_URL=//p' .env)
  echo
  echo "omw-crm is running. Open this link to create your workspace:"
  echo
  echo "  $url/setup?code=$(sed -n 's/^SETUP_CODE=//p' .env)"
  echo
  echo "A backup is made every day in $(pwd)/backups. Copy that folder and .env to another place."
}

main "$@"
