# OMW CRM - Personal/Professional CRM System

A modern, minimalist CRM system built with Deno, Hono, React, and PostgreSQL. Perfect for managing contacts, organizations, deals, activities, and detailed relationship tracking.

## 🚀 Features

### Core CRM Functionality

- **Contacts Management**: Store detailed contact information with custom tags
- **Organizations Management**: Track organization relationships and details
- **Deals Pipeline**: Manage deals through customizable stages, including a kanban board view
- **Activities**: Track calls, emails, meetings, notes, and tasks
- **Contact & Activity Notes**: Detailed timestamped notes for comprehensive history
- **Sharing**: Share contacts, deals, and activities with other users (read or read/write)
- **Admin Panel**: User management and system settings for admins

### Advanced Features

- **Custom Tags**: Flexible tagging system for contacts
- **Contact & Activity Detail Pages**: Full history view with inline notes
- **Search & Filtering**: Powerful search across all data including tags
- **Authentication**: httpOnly-cookie JWT authentication
- **Responsive Design**: Works great on desktop and mobile

## Tech Stack

This app runs entirely on **Deno** — one runtime, no Node.js required — as a single Deno workspace with two members that ship as **one unified process in production** (same-origin, no CORS):

### Backend (`api/`)

- **Deno** + **Hono** web framework
- **PostgreSQL** via `@db/postgres` (Deno-native driver)
- **Zod** for request validation
- **JWT** (httpOnly cookies) for authentication
- **bcryptjs** for password hashing

### Frontend (`web/`)

- **React 19** with TypeScript, run via Deno's npm compatibility layer
- **Vite** for fast development and building
- **shadcn/ui** (built on Base UI) + **Tailwind CSS v4** for styling
- **react-router-dom** for navigation
- **react-hook-form** + **zod** for forms
- **Lucide React** for icons

## Getting Started

### Prerequisites

- [Deno](https://deno.com) 2.x
- PostgreSQL (locally installed, or via Docker — see below)

### Installation

1. **Clone the repository**

   ```bash
   git clone <repository-url>
   cd omw-crm
   ```

2. **Start Postgres**

   Either install PostgreSQL locally and create a database, or run it via Docker:

   ```bash
   docker-compose -f docker-compose.dev.yml up -d
   ```

3. **Configure environment variables**

   ```bash
   cp api/.env.example api/.env
   cp web/.env.example web/.env
   ```

   Edit `api/.env` to match your database credentials and set a real `JWT_SECRET`.

4. **Install dependencies**

   ```bash
   deno install
   ```

   This resolves dependencies for the whole workspace (both `api/` and `web/`).

5. **Run database migrations**

   ```bash
   cd api && deno task migrate
   ```

6. **Bootstrap the default admin user**

   ```bash
   deno task seed:admin
   ```

   In development this prints a one-time random password — copy it immediately, it's shown only once. (In production, set `ADMIN_BOOTSTRAP_PASSWORD` beforehand instead — see [DOCKER.md](DOCKER.md).)

   To explore the app with sample data, add a demo account (rerunning resets it):

   ```bash
   deno task seed:demo
   ```

7. **Start the dev servers**

   In two terminals (or `make dev` from the repo root to run both at once):

   ```bash
   cd api && deno task dev     # Hono API on :3003
   cd web && deno task dev     # Vite dev server on :5174, proxies /api to the API
   ```

8. **Access the application**

   Open http://localhost:5174 and log in with the admin credentials from step 6.

## Project Structure

```
omw-crm/
├── deno.json          # workspace root (api + web)
├── api/                # Hono backend
│   ├── src/
│   │   ├── routes/     # one file per resource
│   │   ├── schemas/    # zod validation schemas
│   │   ├── middleware/
│   │   ├── db/          # client, migrations, migration runner, admin bootstrap
│   │   └── types/
│   └── tests/           # deno test suite, run against a real Postgres DB
└── web/                # Vite/React/shadcn frontend
    └── src/
        ├── pages/
        ├── components/
        │   ├── ui/       # shadcn-generated primitives
        │   └── domain/   # app-specific components
        ├── contexts/
        ├── hooks/
        └── lib/
            ├── api/       # one client module per resource
            └── types/
```

## Usage

### First Time Setup

1. **Log in** with the default admin account created during `seed:admin` (or register a new account, if registration is enabled).
2. **Add Organizations**: Start by adding the organizations you work with.
3. **Add Contacts**: Create contact records and associate them with organizations.
4. **Create Deals**: Track sales opportunities through your pipeline.
5. **Monitor Dashboard**: View overview metrics and upcoming activities.

### Key Workflows

**Managing Contacts**: search, filter by tags/status, view full history (with notes) on the contact detail page.

**Importing Contacts**: on the Contacts page, choose **Import** and pick a vCard (`.vcf`) or CSV file. Works with exports from Mac and iPhone contacts, Android, Google Contacts, LinkedIn and Outlook. You review the list first, and likely duplicates start unselected. Contact photos aren't imported.

**Deal Management**: create deals with values, stages, and close dates; view them as a kanban board grouped by stage.

**Sharing**: share a contact, deal, or activity with another user directly from its row — grant read-only or read/write access. See everything shared with or by you under "Shared Items".

**Admin Panel** (admin users only): manage users and roles, and toggle system settings like registration and user limits.

## API

All endpoints are mounted under `/api`. Resources: `auth`, `contacts`, `organizations`, `deals` (plus `/deals/stages` and `/deals/by-stage`), `activities` (plus `/activities/upcoming` and `PATCH /activities/:id/toggle-complete`), `contact-notes`, `activity-notes`, `admin` (admin-only), `shares`.

Auth is via an httpOnly `token` cookie set on login/register — the frontend's API client always sends `credentials: "include"`.

## Database Schema

PostgreSQL, main tables:

- **users** — accounts, authentication, roles
- **organizations** — organization profiles
- **contacts** — individual contact records
- **deals** / **deal_stages** — sales pipeline
- **activities** — tasks, meetings, calls, etc.
- **contact_notes** / **activity_notes** — timestamped notes
- **shares** — cross-user sharing grants
- **system_settings** — admin-configurable app settings

## Security Features

- **httpOnly cookies** for JWT storage (same-origin, `SameSite=strict`)
- **bcryptjs** password hashing
- **Zod** request validation on every route
- **Rate limiting** (in-memory, per-IP)
- **Secure headers** via Hono's `secureHeaders()`
- Ownership and share-permission checks on every resource (read vs. write shares are enforced server-side, not just hidden in the UI)

## Development

```bash
# Backend tests (against a real Postgres test DB)
cd api && deno task test

# Type-check
deno check src/main.tsx   # from web/
deno check src/main.ts    # from api/

# Production build (frontend)
cd web && deno task build
```

See [DOCKER.md](DOCKER.md) for containerized production deployment.

## License

Copyright (C) 2025-2027 Duc

OMW CRM is free, open source software under the [GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-only`).

You can use, change, and share it, including commercially. If you let others use a changed version over a network, you must offer them its source code under the same license.
