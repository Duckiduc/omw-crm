# Installer omw-crm

*[In English](../installation.md)*

## 1. Prévoir un serveur et un nom de domaine

Tout serveur Linux avec [Docker](https://docs.docker.com/engine/install/) convient. Nous avons mesuré l'application à deux tailles :

| Personnes connectées en même temps | Contacts | Serveur | 95 % des pages répondent en moins de |
|---|---|---|---|
| 15 | 50 000 | 1 processeur, 1 Go de mémoire | 0,1 seconde |
| 100 | 200 000 | 2 processeurs, 4 Go de mémoire | 0,2 seconde |

Ces durées sont celles du serveur, sans le trajet par internet. Comptez 10 Go de disque, plus vos pièces jointes et 14 jours de sauvegardes.

**Choisissez un hébergeur dans l'Union européenne**, pour que les données de vos clients restent soumises au droit européen. Demandez-lui un contrat de sous-traitance des données, obligatoire selon le RGPD.

Créez ensuite un nom comme `crm.exemple.fr` chez votre fournisseur de domaine, avec un enregistrement A vers l'adresse du serveur. Les ports 80 et 443 doivent être ouverts.

## 2. Installer

Sur le serveur :

```bash
curl -fsSL https://raw.githubusercontent.com/Duckiduc/omw-crm/main/install.sh | sh -s crm.exemple.fr
```

Si votre compte n'a pas le droit d'utiliser Docker, ajoutez `sudo` devant `sh`.

L'installateur crée un dossier `omw-crm` avec vos réglages et des mots de passe aléatoires dans `.env`, démarre l'application et sa base de données, et obtient un certificat HTTPS. Il se termine par un lien. Ouvrez-le pour créer votre espace et le premier administrateur. Ce lien contient un code : personne ne peut le faire avant vous.

**Pour l'essayer sur votre ordinateur**, n'indiquez pas de domaine. L'application s'ouvre alors sur http://localhost:3002.

## 3. Premiers réglages

1. **Réglages > E-mail :** indiquez le serveur de messagerie de l'entreprise et envoyez-vous un test. Sans lui, vous copiez les liens d'invitation et de mot de passe et les transmettez vous-même.
2. **Réglages > Utilisateurs et équipes :** invitez vos collègues.
3. **Mon compte :** activez la double authentification, au moins pour les administrateurs.

## Sauvegardes

La base de données et tous les fichiers sont sauvegardés chaque jour dans le dossier `backups`, et conservés 14 jours. Réglages > Système affiche la dernière sauvegarde.

**Copiez-les ailleurs.** Une sauvegarde restée sur le serveur disparaît avec lui. Par exemple, chaque jour depuis un autre ordinateur :

```bash
rsync -a utilisateur@crm.exemple.fr:omw-crm/backups/ ./sauvegardes-crm/
```

Copiez aussi `.env` une fois, et gardez le tout privé : ces fichiers contiennent toutes vos données.

- Pour en faire une tout de suite : `docker compose run --rm backup sh /scripts/backup.sh now`
- Pour revenir à l'une d'elles : `./restore.sh daily-2027-01-31_020000.tar.gz`. Tout le contenu de l'application est remplacé.
- Pour changer de serveur : installez-y la même version, placez la sauvegarde dans son dossier `backups`, puis restaurez-la.

## Mises à jour

```bash
cd omw-crm
./update.sh
```

Une sauvegarde est faite avant la mise à jour. En cas d'échec, la version précédente et ses données sont remises en place. L'application est indisponible pendant une minute environ.

## Réglages dans `.env`

Après une modification, lancez `docker compose up -d`.

| Réglage | Rôle |
|---|---|
| `DOMAIN`, `COMPOSE_PROFILES=https` | L'adresse, et le serveur HTTPS intégré |
| `APP_URL` | L'adresse complète utilisée par vos collègues, pour les liens dans les e-mails |
| `APP_PORT` | Le port sur le serveur (3002) |
| `BIND_ADDRESS` | `127.0.0.1` ne répond qu'au serveur lui-même, `0.0.0.0` à tout le monde |
| `TRUST_PROXY` | `true` derrière un proxy, pour que les limites de connexion voient l'adresse de chaque visiteur |
| `BACKUPS_DIR`, `BACKUP_KEEP_DAYS` | L'emplacement des sauvegardes (`./backups`), et leur durée en jours (14) |
| `DB_POOL_SIZE` | Le nombre de connexions à la base (20) |

**Avec votre propre proxy** (nginx, Traefik, Caddy) : installez sans domaine, indiquez `APP_URL=https://crm.exemple.fr` et `TRUST_PROXY=true`, et envoyez les visiteurs vers `127.0.0.1:3002`. Le proxy doit renseigner `X-Forwarded-For`.

**Sur un réseau de bureau sans HTTPS :** indiquez `APP_URL=http://192.168.1.10:3002` avec l'adresse du serveur, et `BIND_ADDRESS=0.0.0.0`. Les mots de passe circulent alors sans chiffrement : réservez cela à un réseau de confiance.

## Vos obligations sur les données

Votre entreprise décide de ce qu'elle note sur les personnes : c'est elle qui en est responsable. L'application vous aide à :

- **noter l'origine** des données et les oppositions à la prospection, sur chaque contact ;
- **répondre à une demande** d'accès ou d'effacement, avec « Exporter ses données » et « Effacer ses données » ;
- **ne pas garder les données trop longtemps**, avec la liste de Réglages > Données : les personnes qui ne se sont pas manifestées depuis 3 ans.

Ajoutez ce fichier clients à votre [registre des traitements](https://www.cnil.fr/fr/RGPD-le-registre-des-activites-de-traitement). Ce guide ne remplace pas l'avis d'un juriste.

## Si vous l'avez installé avant la version 1.0

Ces installations sont construites à partir du code source. Dans ce dossier :

```bash
docker cp omw-crm-app:/workspace/api/uploads ./uploads-avant-1.0   # garde les photos, au cas où elles ne sont pas dans un volume
git pull
make prod
```

Si vos collègues l'ouvrent à une autre adresse que http://localhost:3002, ajoutez d'abord cette adresse à `.env`, par exemple `APP_URL=https://crm.exemple.fr`, ainsi que `TRUST_PROXY=true` si elle passe par votre propre proxy.

`make prod` ajoute les réglages manquants à `.env`, fait une sauvegarde et met les données à jour. S'il manque des photos ensuite, lancez `docker compose cp ./uploads-avant-1.0/. app:/workspace/api/uploads`. Lisez d'abord [ce qui change](../../CHANGELOG.md) pour vos collègues.

## En cas de problème

- **La page ne s'ouvre pas :** `docker compose ps` montre ce qui tourne, et `docker compose logs` ce qui bloque.
- **Pas de certificat :** vérifiez que le domaine mène à ce serveur et que les ports 80 et 443 sont ouverts, puis lisez `docker compose logs proxy`.
- **Quelqu'un a oublié son mot de passe :** avec un serveur de messagerie, « Mot de passe oublié ? » fonctionne pour tout le monde. Sinon, un administrateur crée un lien dans Réglages > Utilisateurs et équipes.
- **Le seul administrateur ne peut plus se connecter :** sur le serveur, lancez `docker compose exec app deno run -A src/passwordLink.ts son@adresse.fr`. La commande affiche un lien pour choisir un nouveau mot de passe, et désactive la double authentification de ce compte.
