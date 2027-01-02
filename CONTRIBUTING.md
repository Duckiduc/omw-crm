# Contributing

Thank you for helping. Bug reports, translations and guides are as welcome as code.

## Before you start

- **A bug:** open an issue with what you did, what you expected and what happened. Security problems go through [SECURITY.md](SECURITY.md) instead.
- **A new feature:** open an issue first, so we can agree on it before you spend time on it. omw-crm is for companies of 1 to 250 people who want something simple, so we turn down many good ideas.

## Running it

You need [Deno](https://deno.com) 2.9 and PostgreSQL 15 or later. The steps are in the [README](README.md#development).

The code has two parts:

- `api/`: the server (Hono, PostgreSQL). `src/routes/` has one file per resource.
- `web/`: the browser app (React, Tailwind, shadcn/ui).

Some rules that aren't obvious from the code:

- **Who can see and edit what** is decided in `api/src/utils/access.ts` only. Every query on records goes through it, and `api/tests/access.test.ts` checks each role.
- **Texts** go in both `web/src/locales/en.json` and `fr.json`. Dates, numbers and amounts go through `web/src/lib/format.ts`.
- **The code says `organization`** where the screens say "Company" or "Entreprise".
- **Database changes** are new files in `api/src/db/migrations/`. Never edit one that was released.
- **Errors** from the API have a stable `code`, translated under `errors` in the locale files.

## Sending a change

1. Run `make test` and `make check`. If you touched the installation, also run `make test-install`.
2. Add a test for what you changed.
3. Check new screens in both languages, with the keyboard only, and at 375 pixels wide.
4. Open a pull request that says what changes for the person using the app.

## Licence of your contributions

omw-crm is published under the [AGPL, version 3](LICENSE). By contributing, you confirm that the work is yours to give, and you agree that:

- it is published under that licence;
- the project's copyright holder may also offer it under other licence terms, for example to fund the project.

You keep the copyright on your work.

## Publishing a release

1. Set the version in `api/deno.json` and describe it in `CHANGELOG.md`, in plain language.
2. Push a tag with the same number, such as `v1.1.0`. GitHub runs the tests, tries an installation and an update, and publishes the image.
