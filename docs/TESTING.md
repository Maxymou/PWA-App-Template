# Tests

| Commande                   | Contenu                                                                            |
| -------------------------- | ---------------------------------------------------------------------------------- |
| `npm run check`            | Lint, types, tests unitaires et d'intégration, build                               |
| `npm run test -w backend`  | API réelle sur base temporaire : sessions, droits, limites, images, import V1      |
| `npm run test -w frontend` | Client HTTP, couleurs, connexion, confirmation du mot de passe                     |
| `npm run test:tools`       | Mise à jour, sauvegarde, initialisation, Host API. Vrais dépôts Git, Docker simulé |
| `npm run test:e2e`         | Navigateur Chromium, ordinateur et mobile, sur le build de production              |

Les tests de bout en bout demandent un build à jour et, la première fois, un navigateur :

```bash
npx playwright install chromium
```

```bash
npm run build && npm run test:e2e
```

Pour viser une installation Docker **neuve et jetable** (les tests changent le mot de passe administrateur et suppriment la personnalisation) :

```bash
E2E_BASE_URL=http://localhost:3000 E2E_ADMIN_PASSWORD='<mot de passe initial>' npm run test:e2e
```

## Intégration continue

`.github/workflows/ci.yml` lance ces tests à chaque _pull request_, puis installe l'application avec Docker comme sur un serveur et rejoue les parcours dessus. Elle audite aussi les dépendances (seuil modéré), cherche des secrets dans tout l'historique, vérifie les scripts et analyse les images. Une faille critique corrigeable bloque, une faille élevée est affichée.

## À faire sur de vrais appareils

Ces points ne sont **pas** couverts par les tests automatiques. Chromium en mode mobile vérifie l'affichage, pas le comportement de Safari ni l'installation réelle.

### iPhone (Safari, en HTTPS)

- [ ] Partager → Sur l'écran d'accueil : bonne icône, bon nom.
- [ ] L'application installée s'ouvre sans barre Safari, sans bande vide en haut ni en bas.
- [ ] La barre de navigation basse n'est pas gênée par la barre d'accueil. Vérifier aussi en paysage.
- [ ] Toucher un champ n'agrandit pas la page, et le clavier ne cache pas le bouton d'envoi.
- [ ] La session tient après fermeture et réouverture de l'application.
- [ ] Mode avion : l'écran « hors connexion » s'affiche, puis l'application revient avec le réseau.
- [ ] Après une mise à jour du serveur, « Nouvelle version disponible » apparaît au retour dans l'application.
- [ ] VoiceOver : connexion, navigation et fermeture d'une fenêtre.

### Android (Chrome)

- [ ] Paramètres → Installer, ou menu du navigateur.
- [ ] L'icône est bien cadrée dans la forme du lanceur.
- [ ] Le geste retour ferme une fenêtre ou change de page sans quitter l'application.

### Serveur

- [ ] `install-host-api.sh` sur une vraie machine avec systemd, puis une mise à jour depuis la page Système.
- [ ] Certificat, en-têtes et adresse réelle des visiteurs derrière Nginx Proxy Manager.
- [ ] Restauration d'une sauvegarde sur une autre machine.
