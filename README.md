# omw-crm

A CRM for companies of 1 to 250 people, in French and English. Everyone shares one customer base, hosted on your own server. Free and open source.

*[Guide d'installation](docs/fr/installation.md) et [guide d'utilisation](docs/fr/utilisation.md) en français.*

## What it does

- **One page per company**, with its contacts, deals and every exchange in one history.
- **My day** shows what is late, what is planned, and which deals and customers are being forgotten.
- **A pipeline** to drag deals through your own stages, with a forecast and the reasons deals are lost.
- **Made for France:** amounts in euros, and company details filled in from the public register by name or SIREN.
- **Your data stays yours:** import from Excel, CSV or vCard, export everything at any time, and answer data protection requests.
- **Roles and teams** decide who edits what. Private records stay private.

It sends no usage data. Two outside services are on by default, and an administrator can turn both off: the French company register, and a daily check for a new version.

## Install it

You need a server with [Docker](https://docs.docker.com/engine/install/) and a domain name that points to it.

```bash
curl -fsSL https://raw.githubusercontent.com/Duckiduc/omw-crm/main/install.sh | sh -s crm.example.com
```

It ends with a link to create your workspace. HTTPS and daily backups are set up for you. To update later, run `./update.sh` in the same folder.

- [Installation guide](docs/installation.md): choosing a server, HTTPS, backups, updates
- [User guide](docs/user-guide.md)
- [What changed in each version](CHANGELOG.md)

## Development

You need [Deno](https://deno.com) 2.9 and PostgreSQL 15 or later. Node.js isn't needed.

```bash
deno install
make dev-db                          # a database in Docker, or use your own
cp api/.env.example api/.env         # then adjust the database settings
make migrate
make seed-demo                       # optional sample data
make dev
```

Open http://localhost:5174. Without sample data, the first visit creates the workspace.

`make help` lists the other commands. To contribute, read [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem, read [SECURITY.md](SECURITY.md).

To run your own changes on a server, use `make prod` in place of the installer.

## Licence

Copyright (C) 2025-2027 Duc

omw-crm is free software under the [GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-only`). You can use, change and share it, including commercially. If you let others use a changed version over a network, you must offer them its source code under the same licence.
