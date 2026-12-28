# Mise à jour et retour arrière

```bash
./scripts/update.sh
```

| Option         | Effet                                                                             |
| -------------- | --------------------------------------------------------------------------------- |
| `--check`      | Liste les changements disponibles, ne modifie rien                                |
| `--ref v2.1.0` | Installe une version précise (étiquette ou commit)                                |
| `--rebuild`    | Reconstruit la version installée, par exemple après un changement d'image de base |
| `--rollback`   | Revient à la version précédente                                                   |

## Déroulement

1. Refuse de continuer si une autre opération est en cours, si des fichiers versionnés ont été modifiés sur le serveur, si l'historique a divergé, ou s'il reste moins de 1 Gio de disque.
2. Sauvegarde les données.
3. Construit les nouvelles images **pendant que l'ancienne version tourne**.
4. Bascule, puis vérifie que les conteneurs exécutent la bonne révision, qu'ils ne redémarrent pas en boucle pendant 10 secondes, et que l'application répond.
5. En cas d'échec, remet le code et les images précédents. Si la structure de la base avait changé, les données d'avant la mise à jour sont restaurées.

`.env`, les volumes et la personnalisation ne sont jamais réinitialisés. Le résultat est écrit dans `runtime/update-status.json`.

| Code | Signification                                         |
| ---- | ----------------------------------------------------- |
| 0    | Réussite, ou déjà à jour                              |
| 1    | Échec, l'ancienne version est restée en service       |
| 2    | Échec du retour automatique : intervention nécessaire |
| 3    | Échec, version précédente rétablie                    |
| 64   | Option incorrecte                                     |
| 75   | Une autre opération est en cours                      |

## Choisir ce qui est installé

Dans `.env`, `UPDATE_CHANNEL=branch` suit `UPDATE_BRANCH` ; `release` installe la dernière étiquette `vX.Y.Z`, plus prudent en production. `UPDATE_REQUIRE_SIGNATURE=true` refuse un commit ou une étiquette dont la signature Git n'est pas valide (les clés publiques doivent être connues du compte qui lance le script).

## Revenir en arrière

```bash
./scripts/update.sh --rollback
```

Un seul retour est possible, vers la version d'avant la dernière mise à jour. **Attention** : si cette mise à jour avait changé la structure de la base, les données saisies depuis sont remplacées par celles de la sauvegarde. L'état actuel est sauvegardé juste avant.

Le script laisse alors le dépôt sur l'ancienne version. La prochaine exécution sans option réinstalle la plus récente.

## Intervention manuelle (code 2)

```bash
docker compose logs --tail=100 backend
```

Repérez l'ancienne révision (`from`) dans `runtime/update-status.json` et la dernière archive dans `backups/`, puis :

```bash
git checkout <ancienne-révision>
```

```bash
docker compose up -d --build --wait
```

```bash
./scripts/restore.sh backups/<archive>.tar.gz
```

## Modifications locales sur le serveur

Le script s'arrête au lieu de les effacer. Reportez-les dans votre dépôt, ou écartez-les avec `git stash`. Pour adapter Docker à un serveur sans toucher aux fichiers versionnés, créez un `docker-compose.override.yml` et citez-le dans `COMPOSE_FILE`.
