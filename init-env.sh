#!/bin/sh
# Creates .env with random secrets for the production setup
# (docker-compose.yml). Never changes an existing .env.
set -eu

cd "$(dirname "$0")"

if [ -e .env ]; then
  echo ".env already exists, leaving it unchanged."
  exit 0
fi

# 32 random bytes as hex, so values need no quoting anywhere.
random_hex() {
  od -An -tx1 -N32 /dev/urandom | tr -d ' \n'
}

DB_PASSWORD=$(random_hex)
JWT_SECRET=$(random_hex)
ADMIN_BOOTSTRAP_PASSWORD=$(random_hex | cut -c1-24)

umask 077
cat > .env <<EOF
# Secrets for docker-compose.yml. Keep this file private and back it up.
DB_PASSWORD=$DB_PASSWORD
JWT_SECRET=$JWT_SECRET
# First password of admin@omwcrm.local. Only used to create that account.
ADMIN_BOOTSTRAP_PASSWORD=$ADMIN_BOOTSTRAP_PASSWORD
EOF

echo "Created .env with random secrets. Keep it private and back it up."
echo "The first administrator's password is ADMIN_BOOTSTRAP_PASSWORD in that file."
