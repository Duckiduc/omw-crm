# OMW CRM - Docker Setup

The production image bundles the API and the built frontend into **one Deno process on one port** — there's no separate frontend container, and no CORS configuration, because the browser only ever talks to that one origin.

For local development, Docker is only used to run Postgres; the app itself runs natively via `deno task dev` (see the main [README](README.md)) since that's faster than containerizing two dev servers.

## Quick Start

### Local development database

```bash
docker-compose -f docker-compose.dev.yml up -d
# or: make dev-db
```

Then run the app natively — see the README's "Development" section (or `make dev`).

### Production

```bash
./init-env.sh                  # creates .env with random secrets
docker-compose up --build -d
# or, for both steps: make prod
```

`.env` holds the database password, the sign-in secret and the first administrator's password. Keep it private and back it up. Without it, `docker-compose` stops with an error instead of falling back to a known password.

If you already have an install, follow [Upgrading](#upgrading-an-install-without-a-env-file) first.

**Production URL:** http://localhost:3002 — serves both the app UI and `/api/*`.

## Services

### Database (PostgreSQL)

- **Image:** postgres:15-alpine
- **Port:** not published in production, so only the app can reach it. Use `make db-shell` to open a shell. The development database is published on 5432.
- **Database:** omw_crm / **User:** postgres / **Password:** `DB_PASSWORD` from `.env` (`postgres` in development)

### App (Deno: Hono API + built React/shadcn frontend)

- **Port:** 3002
- **Health check:** http://localhost:3002/health

## Environment Variables

| Variable | Purpose |
|---|---|
| `ENVIRONMENT` | `development` / `production` |
| `PORT` | App port (default 3002) |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Postgres connection |
| `JWT_SECRET` | Required — sign/verify auth cookies. The app refuses to start in production with one of the example values from this repository |
| `JWT_EXPIRES_IN` | Token lifetime (default `7d`) |
| `ADMIN_BOOTSTRAP_PASSWORD` | **Required in production.** The admin bootstrap refuses to generate a random password silently outside of dev — `./init-env.sh` creates one. Change it after logging in. |

There is no `FRONTEND_URL` or `CORS_ORIGINS` — the unified app is same-origin by construction, so neither is needed.

## Database Setup

Tables are **not** created automatically on container start. Run migrations once after the containers are up:

```bash
docker-compose exec app deno task migrate
# or: make migrate
```

Then bootstrap the default admin (creates `admin@omwcrm.local`, using `ADMIN_BOOTSTRAP_PASSWORD`):

```bash
docker-compose exec app deno task seed:admin
```

In development (no `ADMIN_BOOTSTRAP_PASSWORD` set), the bootstrap instead generates a random one-time password and prints it once — copy it immediately, it's never stored anywhere.

## Common Operations

```bash
# View logs
docker-compose logs -f app
docker-compose logs -f db

# Container shells
docker-compose exec app sh
docker-compose exec db psql -U postgres omw_crm

# Backup / restore
docker-compose exec db pg_dump -U postgres omw_crm > backup.sql
docker-compose exec -T db psql -U postgres omw_crm < backup.sql

# Stop / clean
docker-compose down
docker-compose down -v   # ⚠️ also deletes the database volume
```

All of the above have `make` shortcuts — run `make help` for the full list.

## Upgrading an install without a `.env` file

Earlier versions had fixed secrets in `docker-compose.yml`. Your data stays in place, but everyone has to sign in again. Run these from the project folder:

```bash
# 1. Save contact photos. Earlier versions kept them inside the container.
#    An error here means there are none.
docker cp omw-crm-app:/workspace/api/uploads ./uploads-backup

# 2. Create .env, give the existing database its new password, and restart
make prod
make migrate

# 3. Put the photos back, if step 1 saved any
docker cp ./uploads-backup/. omw-crm-app:/workspace/api/uploads
```

If the old install could be reached from the internet, also change the password of `admin@omwcrm.local` and check the user list in the admin panel. The old secrets are public.

## Security Notes

Before deploying to production:

1. Create `.env` with `./init-env.sh`, so every secret is random.
2. Change the administrator's password after the first login, via the Profile page.
3. Put the app behind HTTPS (reverse proxy / load balancer) — cookies are marked `secure` in production, so they won't be sent over plain HTTP.
