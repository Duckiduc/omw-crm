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
docker-compose up --build -d
# or: make prod
```

**Production URL:** http://localhost:3002 — serves both the app UI and `/api/*`.

## Services

### Database (PostgreSQL)

- **Image:** postgres:15-alpine
- **Port:** 5432
- **Database:** omw_crm / **User:** postgres / **Password:** postgres

### App (Deno: Hono API + built React/shadcn frontend)

- **Port:** 3002
- **Health check:** http://localhost:3002/health

## Environment Variables

| Variable | Purpose |
|---|---|
| `ENVIRONMENT` | `development` / `production` |
| `PORT` | App port (default 3002) |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Postgres connection |
| `JWT_SECRET` | Required — sign/verify auth cookies |
| `JWT_EXPIRES_IN` | Token lifetime (default `7d`) |
| `ADMIN_BOOTSTRAP_PASSWORD` | **Required in production.** The admin bootstrap refuses to generate a random password silently outside of dev — set this before first run, then change it after logging in. |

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

## Security Notes

Before deploying to production:

1. Set a strong, random `JWT_SECRET`.
2. Set `ADMIN_BOOTSTRAP_PASSWORD` to something you'll actually use, then change it after first login via the Profile page.
3. Change the database password from the `postgres`/`postgres` default.
4. Put the app behind HTTPS (reverse proxy / load balancer) — cookies are marked `secure` in production, so they won't be sent over plain HTTP.
