# The app runs natively in development, and in Docker on a server: see README.md.
COMPOSE = docker compose -f docker-compose.yml -f docker-compose.build.yml
DB_DEV = docker compose -f docker-compose.dev.yml

.PHONY: help dev dev-db stop-dev-db migrate seed-demo test test-install check prod backup logs stop db-shell

help: ## Show this list
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

dev: ## Run the API and the web app for development (Ctrl+C stops both)
	@trap 'kill 0' EXIT; \
	(cd api && deno task dev) & \
	(cd web && deno task dev) & \
	wait

dev-db: ## Start a development database in Docker
	$(DB_DEV) up -d

stop-dev-db: ## Stop the development database, keeping its data
	$(DB_DEV) down

migrate: ## Apply database changes to the development database
	cd api && deno task migrate

seed-demo: ## Add a demo workspace to the development database
	cd api && deno task seed:demo

test: ## Run the API tests
	cd api && deno task test

check: ## Check types and style, and build the web app
	cd api && deno check src/main.ts && deno lint
	cd web && deno task check && deno task lint && deno task build

test-install: ## Try the installer, an update and a failing update in Docker
	docker/test-install.sh

# Postgres only reads its password when the database is first created, so one
# made by an older version is told about the password in .env.
prod: ## Build from this folder and run it on this server, after a backup
	./init-env.sh
	$(COMPOSE) build app
	mkdir -p backups
	$(COMPOSE) down
	$(COMPOSE) up -d --wait db
	@echo "ALTER USER postgres PASSWORD :'pw';" | $(COMPOSE) exec -T db \
		sh -c 'psql -q -v ON_ERROR_STOP=1 -v pw="$$POSTGRES_PASSWORD" -U postgres -d omw_crm'
	$(COMPOSE) run --rm -T backup sh /scripts/backup.sh now before-update
	$(COMPOSE) run --rm -T app deno run -A src/db/migrate.ts
	$(COMPOSE) up -d --wait
	@echo "Running at $$(sed -n 's/^APP_URL=//p' .env)"
	@echo "On a new server, create the workspace at $$(sed -n 's/^APP_URL=//p' .env)/setup?code=$$(sed -n 's/^SETUP_CODE=//p' .env)"

backup: ## Back up the server now, into backups/
	docker compose run --rm -T backup sh /scripts/backup.sh now

logs: ## Follow the server's messages
	docker compose logs -f app

stop: ## Stop the server, keeping its data
	docker compose down

db-shell: ## Open a database prompt on the server
	docker compose exec db psql -U postgres -d omw_crm
