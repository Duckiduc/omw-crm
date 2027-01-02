# Security

## Reporting a problem

Please don't open a public issue. Report it privately on GitHub: open the repository's **Security** tab and choose **Report a vulnerability**.

Say what you found, how to reproduce it, and which version you use (Settings > System). Don't include real customer data.

Fixes are made for the latest version. They are announced in [CHANGELOG.md](CHANGELOG.md) once an update is available.

## If you run omw-crm

- Keep it up to date with `./update.sh`. Settings > System shows when a new version exists.
- Serve it over HTTPS, and ask administrators to turn on two-step sign-in.
- Keep `.env` private and copy the `backups` folder to another place.

The [installation guide](docs/installation.md) explains each of these.
