#!/bin/bash
set -e

echo "🚀 Setting up OMW CRM Project..."

if ! command -v deno &> /dev/null; then
    echo "❌ Deno is not installed. Install it from https://deno.com first."
    exit 1
fi

if ! command -v psql &> /dev/null; then
    echo "⚠️  psql not found locally. You can still run Postgres via Docker:"
    echo "   docker-compose -f docker-compose.dev.yml up -d"
fi

echo "📋 Installing dependencies for the whole workspace (api/ + web/)..."
deno install

echo ""
echo "✅ Dependencies installed successfully!"
echo ""
echo "🗄️ Database setup:"
echo "1. Make sure PostgreSQL is running (locally, or via:"
echo "   docker-compose -f docker-compose.dev.yml up -d)"
echo "2. Create a database (e.g. 'omw_crm')"
echo "3. Configure api/.env (copy from api/.env.example) and web/.env (from web/.env.example)"
echo ""
echo "Then run migrations and bootstrap the admin user:"
echo "  cd api && deno task migrate && deno task seed:admin"
echo ""
echo "Then start the dev servers (two terminals, or 'make dev' from the repo root):"
echo "  cd api && deno task dev     # Hono API"
echo "  cd web && deno task dev     # Vite dev server"
echo ""
echo "🎉 Setup complete! Once both are running, open http://localhost:5174"
