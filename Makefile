# OMW CRM Project Management
#
# Local development runs natively (`deno task dev` in api/ and web/) rather
# than in containers — see README.md. Docker is for Postgres in dev and for
# the full production image (one Deno process, API + built frontend).

.PHONY: help dev dev-db prod build stop clean logs migrate migrate-local \
        seed-admin test db-shell app-shell status restart backup-db restore-db

help: ## Show this help message
	@echo "OMW CRM Commands:"
	@echo ""
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-15s\033[0m %s\n", $$1, $$2}'

dev-db: ## Start just Postgres in Docker for local dev
	docker-compose -f docker-compose.dev.yml up -d

dev: ## Run the api and web dev servers natively (Ctrl+C stops both)
	@trap 'kill 0' EXIT; \
	(cd api && deno task dev) & \
	(cd web && deno task dev) & \
	wait

prod: ## Build and start the production container (app + db)
	docker-compose up --build -d

build: ## Build the production image without starting it
	docker-compose build

stop: ## Stop all running containers
	docker-compose -f docker-compose.dev.yml down
	docker-compose down

clean: ## Stop containers and remove volumes (⚠️  deletes data)
	docker-compose -f docker-compose.dev.yml down -v
	docker-compose down -v
	docker system prune -f

logs: ## Show logs from the production app container
	docker-compose logs -f app

logs-db: ## Show database logs
	docker-compose logs -f db

migrate: ## Run database migrations against the production container
	docker-compose exec app deno task migrate

migrate-local: ## Run database migrations against a local dev database
	cd api && deno task migrate

seed-admin: ## Bootstrap the default admin user (local dev)
	cd api && deno task seed:admin

test: ## Run the backend test suite
	cd api && deno task test

db-shell: ## Access the database shell
	docker-compose exec db psql -U postgres -d omw_crm

app-shell: ## Access the production app container shell
	docker-compose exec app sh

status: ## Show container status
	docker-compose ps

restart: ## Restart the production containers
	docker-compose restart

backup-db: ## Backup database to backup.sql
	docker-compose exec db pg_dump -U postgres omw_crm > backup.sql
	@echo "Database backed up to backup.sql"

restore-db: ## Restore database from backup.sql
	docker-compose exec -T db psql -U postgres omw_crm < backup.sql
	@echo "Database restored from backup.sql"
