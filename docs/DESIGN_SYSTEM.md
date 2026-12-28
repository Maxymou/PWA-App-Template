# Design system

Un style sobre : fond gris très légèrement teinté, surfaces nettes, bordures fines, une seule couleur d'accent. Police Instrument Sans, livrée avec l'application.

## Changer l'allure

Tout part de `frontend/src/styles/tokens.css` : couleurs des deux thèmes, tailles, espacements, rayons, dimensions du menu. Aucune couleur n'est écrite ailleurs.

L'administrateur choisit la couleur principale. `app/identity.tsx` en dérive l'accent de chaque thème et l'assombrit ou l'éclaircit jusqu'à un contraste suffisant : même un jaune pâle reste lisible.

| Variable                                   | Usage                                         |
| ------------------------------------------ | --------------------------------------------- |
| `--bg`, `--surface`, `--surface-hover`     | Page, cartes, survol                          |
| `--text`, `--text-muted`                   | Texte principal, secondaire                   |
| `--border`, `--border-control`             | Séparations, contour des champs (3:1 minimum) |
| `--accent`, `--on-accent`, `--accent-text` | Bouton principal, son texte, liens            |
| `--success`, `--warning`, `--danger`       | États, avec leur fond `-soft`                 |
| `--space-1` à `--space-7`                  | Espacements                                   |

## Composants (`frontend/src/ui`)

| Composant                                               | À utiliser pour                                                  |
| ------------------------------------------------------- | ---------------------------------------------------------------- |
| `Page`, `Card`, `Details`, `EmptyState`                 | Structure d'un écran. `narrow` pour les formulaires              |
| `Resource`                                              | Données distantes : squelette, erreur avec nouvel essai, contenu |
| `Button`, `ButtonLink`, `IconButton`                    | Un seul `primary` par écran. `IconButton` exige un `label`       |
| `TextField`, `PasswordField`, `SelectField`, `TextArea` | Libellé, aide et erreur reliés pour les lecteurs d'écran         |
| `Segmented`                                             | Deux à quatre choix exclusifs                                    |
| `Dialog`, `useConfirm`                                  | Formulaire court, confirmation d'une action destructrice         |
| `useToast`                                              | Résultat d'une action. Une erreur reste jusqu'à sa fermeture     |
| `Alert`, `Badge`                                        | Message dans la page, état court                                 |

`Dialog` s'appuie sur l'élément natif `<dialog>` : focus retenu, touche Échap et retour du focus sont pris en charge.

## Tailles d'écran

| Largeur    | Navigation                                                         |
| ---------- | ------------------------------------------------------------------ |
| Ordinateur | Menu latéral, repliable, choix mémorisé                            |
| Tablette   | Menu latéral réduit aux icônes                                     |
| Mobile     | Barre basse avec trois entrées, puis « Plus » pour le menu complet |

Les tableaux deviennent des listes sur mobile. Les marges `--safe-*` évitent l'encoche et la barre d'accueil de l'iPhone. Rien ne doit déborder à 320 px de large.

## Accessibilité

Objectif WCAG 2.2 AA, contrôlé par axe sur tous les écrans et dans les deux thèmes. Un outil automatique ne détecte pas tout ; pour un nouvel écran, vérifiez aussi :

- le parcours complet au clavier, avec un focus toujours visible ;
- qu'aucune information ne repose sur la couleur seule ;
- les zones tactiles, 44 px au doigt ;
- le comportement avec `prefers-reduced-motion`.

## Écrire les textes

Phrases courtes, vouvoiement, verbe d'action sur les boutons (« Créer l'utilisateur » plutôt que « Valider »). Une erreur dit ce qui s'est passé et quoi faire.
