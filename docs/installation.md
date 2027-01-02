# Installing omw-crm

*[En français](fr/installation.md)*

## 1. Get a server and a domain

Any Linux server with [Docker](https://docs.docker.com/engine/install/) works. We measured how the app behaves at two sizes:

| People using it at once | Contacts | Server | 95% of pages answer within |
|---|---|---|---|
| 15 | 50,000 | 1 CPU, 1 GB of memory | 0.1 seconds |
| 100 | 200,000 | 2 CPUs, 4 GB of memory | 0.2 seconds |

Times are for the server alone, without the trip over the internet. Count 10 GB of disk, plus the files you attach and 14 days of backups.

**Choose a host in the European Union**, so your customers' data stays under European law. Ask it for a data processing agreement, which the GDPR requires.

Then create a name such as `crm.example.com` at your domain provider, with an A record that points to the server's address. Ports 80 and 443 must be open.

## 2. Install

On the server:

```bash
curl -fsSL https://raw.githubusercontent.com/Duckiduc/omw-crm/main/install.sh | sh -s crm.example.com
```

If your account may not use Docker, put `sudo` before `sh`.

The installer creates an `omw-crm` folder with your settings and random passwords in `.env`, starts the app and its database, and gets an HTTPS certificate. It ends with a link. Open it to create your workspace and the first administrator. The link contains a code, so nobody can do it before you.

**To try it on your own computer**, leave the domain out. The app then opens at http://localhost:3002.

## 3. First settings

1. **Settings > Email:** enter your company's mail server and send yourself a test. Without it, you copy invitation and password links and pass them on yourself.
2. **Settings > Users and teams:** invite your colleagues.
3. **My account:** turn on two-step sign-in, at least for administrators.

## Backups

A backup of the database and all files is made every day in the `backups` folder, and kept for 14 days. Settings > System shows the last one.

**Copy them to another place.** A backup on the same server is lost along with it. For example, from another computer, every day:

```bash
rsync -a user@crm.example.com:omw-crm/backups/ ./crm-backups/
```

Copy `.env` once too, and keep both private: they contain everything.

- To make one now: `docker compose run --rm backup sh /scripts/backup.sh now`
- To go back to one: `./restore.sh daily-2027-01-31_020000.tar.gz`. This replaces everything in the app.
- To move to a new server: install the same version there, put the backup in its `backups` folder, and restore it.

## Updates

```bash
cd omw-crm
./update.sh
```

It makes a backup, then updates. If anything fails, it puts the previous version and its data back. The app is unavailable for about a minute.

## Settings in `.env`

After a change, run `docker compose up -d`.

| Setting | What it does |
|---|---|
| `DOMAIN`, `COMPOSE_PROFILES=https` | The address, and the built-in HTTPS proxy |
| `APP_URL` | The full address people use, for links in emails |
| `APP_PORT` | The port on the server (3002) |
| `BIND_ADDRESS` | `127.0.0.1` answers only on the server itself, `0.0.0.0` to everyone |
| `TRUST_PROXY` | `true` behind a proxy, so sign-in limits see each visitor's own address |
| `BACKUPS_DIR`, `BACKUP_KEEP_DAYS` | Where backups go (`./backups`), and for how many days (14) |
| `DB_POOL_SIZE` | Database connections (20) |

**With your own proxy** (nginx, Traefik, Caddy): install without a domain, set `APP_URL=https://crm.example.com` and `TRUST_PROXY=true`, and send visitors to `127.0.0.1:3002`. The proxy must set `X-Forwarded-For`.

**On an office network without HTTPS:** set `APP_URL=http://192.168.1.10:3002` with the server's address, and `BIND_ADDRESS=0.0.0.0`. Passwords then cross the network unencrypted, so only do this on a network you trust.

## If you installed it before version 1.0

Those installs are built from the source code. In that folder:

```bash
docker cp omw-crm-app:/workspace/api/uploads ./uploads-before-1.0   # keeps contact photos, in case they aren't in a volume
git pull
make prod
```

If people open it at another address than http://localhost:3002, first add that address to `.env`, such as `APP_URL=https://crm.example.com`, and `TRUST_PROXY=true` if it goes through your own proxy.

`make prod` adds the missing settings to `.env`, makes a backup and updates the data. If photos are missing afterwards, run `docker compose cp ./uploads-before-1.0/. app:/workspace/api/uploads`. Read [what changes](../CHANGELOG.md) for your colleagues first.

## When something goes wrong

- **The page doesn't open:** `docker compose ps` shows what is running, and `docker compose logs` why not.
- **No certificate:** check that the domain points to this server and that ports 80 and 443 are open, then see `docker compose logs proxy`.
- **Someone forgot their password:** with a mail server set up, "Forgotten password?" works for everyone. Without one, an administrator creates a link in Settings > Users and teams.
- **The only administrator is locked out:** on the server, run `docker compose exec app deno run -A src/passwordLink.ts their@email.com`. It prints a link to choose a new password, and turns two-step sign-in off for that account.
