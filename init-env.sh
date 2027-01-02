#!/bin/sh
# Creates .env with random secrets, or adds what an older .env lacks.
# Never changes a value that is already there.
#   ./init-env.sh [domain]
set -eu
cd "$(dirname "$0")"
umask 077

# Random bytes as hex, so values need no quoting anywhere.
random_hex() {
  od -An -tx1 -N"$1" /dev/urandom | tr -d ' \n'
}

# add <name> <value> [comment]
add() {
  grep -q "^$1=" .env && return
  [ -z "${3:-}" ] || echo "# $3" >> .env
  echo "$1=$2" >> .env
}

[ -e .env ] || echo "# Settings and secrets for docker-compose.yml. Keep this file private and back it up." > .env
chmod 600 .env
# A file someone edited by hand may not end with a new line.
[ -z "$(tail -c 1 .env)" ] || echo >> .env

add DB_PASSWORD "$(random_hex 32)"
add JWT_SECRET "$(random_hex 32)"
add SETUP_CODE "$(random_hex 6)" "Asked for when the first administrator is created, and never again."
[ -z "${OMW_IMAGE:-}" ] || add OMW_IMAGE "$OMW_IMAGE"
add OMW_VERSION "${OMW_VERSION:-local}" "Changed by update.sh."
if [ -n "${1:-}" ]; then
  add DOMAIN "$1"
  add COMPOSE_PROFILES https
  add APP_URL "https://$1"
  add TRUST_PROXY true
else
  add APP_PORT "${APP_PORT:-3002}"
  add APP_URL "http://localhost:${APP_PORT:-3002}" "Address people type to open the app."
fi
