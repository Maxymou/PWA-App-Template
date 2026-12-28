# Sauvegarde et restauration

## Sauvegarder

```bash
./scripts/backup.sh
```

L'archive est créée dans `backups/`, sans interrompre l'application : la base (copie cohérente, même pendant des écritures), le logo et les icônes. Les `BACKUP_KEEP` plus récentes sont gardées (10 par défaut).

L'archive contient des données personnelles et des empreintes de mots de passe : ses droits sont `600`, conservez-les.

**Elle est sur le même disque que l'application.** Copiez-la ailleurs, et gardez aussi une copie de `.env`, qui n'est pas dans l'archive.

Chaque nuit à 3 h, avec `crontab -e` :

```cron
0 3 * * * cd /opt/mon-app && ./scripts/backup.sh >> backups/cron.log 2>&1
```

`update.sh` et `restore.sh` font eux-mêmes une sauvegarde avant d'agir.

## Restaurer

```bash
./scripts/restore.sh backups/<archive>.tar.gz
```

Le script vérifie l'archive, sauvegarde l'état actuel, contrôle l'intégrité de la base, puis remplace les données. Si un contrôle échoue, les données actuelles restent en place. Les sessions reviennent à l'état de l'archive : une session révoquée depuis peut redevenir valable jusqu'à son expiration.

## Reprise sur un nouveau serveur

1. Clonez le dépôt, à la même version ou plus récente.
2. Recopiez `.env`.
3. `docker compose up -d --build --wait`
4. `./scripts/restore.sh <archive>`

Une archive plus **récente** que le code est refusée au démarrage : mettez d'abord le code à jour. Faites l'exercice de temps en temps, une sauvegarde jamais restaurée n'est pas une garantie.

## Archive de la V1

Une archive `…-v1.tar.gz` contient les fichiers bruts de la V1. `restore.sh` la refuse. Avec le code V1 en place et l'application arrêtée :

```bash
docker compose run --rm --no-deps -T backend tar -C / -xzf - < backups/<archive>-v1.tar.gz
```
