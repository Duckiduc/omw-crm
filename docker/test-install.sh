#!/bin/sh
# Checks a real installation: install, add data, restore a backup, update, and
# an update that fails. Runs before each release, and here with "make test-install".
# Uses its own folder, containers, volumes and port, and removes them at the end.
set -eu
cd "$(dirname "$0")/.."
repo=$PWD
temp=$(mktemp -d)
IMAGE=omw-crm-test
export OMW_IMAGE=$IMAGE OMW_SOURCE="file://$temp" OMW_DIR="$temp/omw-crm-test" APP_PORT=${APP_PORT:-3902}
url=http://localhost:$APP_PORT

cleanup() {
  status=$?
  if [ -e "$OMW_DIR/.env" ]; then
    cd "$OMW_DIR"
    [ $status -eq 0 ] || docker compose logs --tail 40
    docker compose down -v > /dev/null 2>&1
  fi
  docker image rm $IMAGE:1.0.0 $IMAGE:1.0.1 $IMAGE:1.0.2 > /dev/null 2>&1 || true
  rm -rf "$temp"
  exit $status
}
trap cleanup EXIT

step() { echo; echo "== $1"; }
fail() { echo "FAILED: $1" >&2; exit 1; }
sql() { docker compose exec -T db psql -U postgres -d omw_crm -Atc "$1"; }
request() { curl -fsS -b "$temp/cookies" -c "$temp/cookies" -H 'Content-Type: application/json' "$@"; }
expect() { [ "$2" = "$3" ] || fail "$1: expected $3, got $2"; }
state() { sql "SELECT (SELECT count(*) FROM organizations) || ' ' || (SELECT count(*) FROM attachments) || ' ' || (SELECT count(*) FROM schema_migrations)"; }

step "Build three versions: the third has a broken database change"
docker build -q -t $IMAGE:1.0.0 .
docker tag $IMAGE:1.0.0 $IMAGE:1.0.1
printf 'CREATE TABLE left_over (id int);\n' > "$temp/9998_works.sql"
printf 'DELETE FROM organizations; SELECT broken;\n' > "$temp/9999_broken.sql"
printf 'FROM %s:1.0.0\nCOPY *.sql /workspace/api/src/db/migrations/\n' $IMAGE > "$temp/Dockerfile"
docker build -q -t $IMAGE:1.0.2 "$temp"
for version in 1.0.0 1.0.1 1.0.2; do
  mkdir -p "$temp/v$version"
  cp -R docker-compose.yml init-env.sh update.sh restore.sh docker "$temp/v$version/"
done

step "Install"
OMW_VERSION=1.0.0 sh "$repo/install.sh" > "$temp/out"
cat "$temp/out"
cd "$OMW_DIR"
docker compose port db 5432 2> /dev/null | grep -q '[1-9]' && fail "the database is reachable from outside"
code=$(sed -n 's/^SETUP_CODE=//p' .env)
body='{"workspaceName":"Test","firstName":"A","lastName":"B","email":"a@example.com","password":"a long enough phrase","language":"fr"'
curl -sS -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -d "$body}" "$url/api/setup" | grep -q 400 || fail "setup works without its code"
request -d "$body,\"code\":\"$code\"}" "$url/api/setup" > /dev/null
id=$(request -d '{"name":"Kept"}' "$url/api/organizations" | sed 's/.*"id":\([0-9]*\).*/\1/')
echo "an attachment" > "$temp/note.txt"
curl -fsS -b "$temp/cookies" -F "file=@$temp/note.txt" -F "organizationId=$id" "$url/api/files" > /dev/null
before=$(state)

step "Back up, lose everything, restore"
backup=$(docker compose run --rm -T backup sh /scripts/backup.sh now | sed -n 's/^Backup written: //p')
sql "DELETE FROM attachments; DELETE FROM organizations" > /dev/null
docker compose exec -T app sh -c 'rm -rf uploads/*'
./restore.sh "$backup" --yes
expect "data after restoring" "$(state)" "$before"
file=$(sql "SELECT id FROM attachments")
expect "file after restoring" "$(request "$url/api/files/$file")" "an attachment"

step "Update"
./update.sh 1.0.1
expect version "$(sed -n 's/^OMW_VERSION=//p' .env)" 1.0.1
expect "data after updating" "$(state)" "$before"

step "An update that fails"
if ./update.sh 1.0.2; then fail "the broken update was accepted"; fi
expect version "$(sed -n 's/^OMW_VERSION=//p' .env)" 1.0.1
expect "data after going back" "$(state)" "$before"
expect "left over" "$(sql "SELECT to_regclass('left_over') IS NULL")" t
expect "file after going back" "$(request "$url/api/files/$file")" "an attachment"
expect image "$(docker compose ps app --format '{{.Image}}')" $IMAGE:1.0.1
[ -z "$(ls -d .update.* 2> /dev/null)" ] || fail "temporary files are left"

step "The daily backup has run"
ls backups/daily-*.tar.gz

echo
echo "Everything works."
