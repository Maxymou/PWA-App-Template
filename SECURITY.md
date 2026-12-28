# Sécurité

## Signaler une faille

N'ouvrez pas de ticket public. Utilisez **Security → Report a vulnerability** sur la page GitHub du dépôt. Indiquez la version, les étapes et l'impact constaté.

La version 2 reçoit les correctifs. La version 1 n'est plus maintenue : elle a des failles connues, décrites dans [l'audit](docs/AUDIT_REPORT.md).

> Si vous créez une application à partir de ce template, adaptez ce fichier et activez _Private vulnerability reporting_ dans les réglages de votre dépôt.

## Ce qui est en place

| Risque                       | Protection                                                                                 |
| ---------------------------- | ------------------------------------------------------------------------------------------ |
| Vol de mot de passe          | `scrypt` avec sel, 12 caractères minimum, mots de passe courants refusés                   |
| Force brute                  | 5 échecs par adresse et compte en 15 min, 40 par adresse, 100 par compte et par heure      |
| Énumération des comptes      | Même réponse et même durée de calcul si le compte n'existe pas                             |
| Vol de session               | Cookie `HttpOnly`, `SameSite=Strict`, `Secure` et `__Host-` en HTTPS ; jeton haché en base |
| Session laissée ouverte      | Expiration, liste des appareils, mot de passe redemandé pour les actions sensibles         |
| CSRF                         | En-tête obligatoire, contrôle de `Origin` et `Sec-Fetch-Site`                              |
| XSS                          | CSP sans script intégré, React, images réencodées en PNG, SVG refusé                       |
| Injection                    | Entrées validées par schéma strict, requêtes SQL paramétrées, aucun shell                  |
| Compromission d'un conteneur | Utilisateur non-root, système en lecture seule, aucune capacité, backend sans Internet     |
| Mauvaise configuration       | En production, refus de démarrer avec un mot de passe initial faible ou d'exemple          |

## Limites à connaître

- **Host API** : son accès à Docker équivaut à `root` sur le serveur. Elle est désactivée par défaut et n'accepte que quatre actions fixes, mais le code installé par une mise à jour s'exécute avec ces droits. Protégez votre dépôt GitHub (2FA, branche protégée) et envisagez `UPDATE_REQUIRE_SIGNATURE=true`.
- **Pas de second facteur** intégré. Pour une application sensible, placez-la derrière un VPN ou un fournisseur d'identité.
- **Sauvegardes non chiffrées** : chiffrez-les avant de les envoyer ailleurs.
- Un administrateur de l'application peut réinitialiser tout compte. Il n'y a pas de journal d'audit dédié, seulement les journaux du backend.
- Les limites de tentatives sont en mémoire : un redémarrage les remet à zéro.

## Bonnes pratiques

- Gardez `.env` et `backups/` lisibles par vous seul, et ne les versionnez jamais.
- Un secret publié dans Git est compromis, même supprimé ensuite : changez-le.
- Mettez à jour régulièrement, y compris avec `./scripts/update.sh --rebuild` après une mise à jour d'image de base.
