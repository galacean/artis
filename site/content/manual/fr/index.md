# Manuel Artis

Artis intègre l'édition de canvas en temps réel dans les workflows créatifs et peut être combiné avec des agents et des applications natives IA. Ce manuel aide les utilisateurs de ces fonctionnalités à identifier le bon point d'entrée produit et le parcours de lecture adapté à leur tâche.

Agent Studio enregistre projets et fichiers dans le service connecté. La conversation de l’accueil suit un script. Pour effectuer une vraie modification avec votre agent, commencez par [Artis Connect](./artis-connect/).

## Ce que vous pouvez faire avec Artis

- **Modifier une composition** : Disposez du texte, des images, des vidéos et d'autres éléments sur un canvas ; ajustez la mise en page, l'ordre et la fenêtre d'affichage.
- **Collaborer avec un agent** : Laissez un agent utiliser le canvas actuel comme contexte, proposer des modifications et les exécuter selon la politique de l'hôte, avec votre validation lorsque nécessaire.
- **Créer dans un espace de travail natif IA** : Gérez des projets, dialoguez avec un agent, générez des prototypes d'interface ou des visuels, et créez ou réutilisez des ressources multimédias dans Agent Studio.
- **Intégrer et étendre** : Les développeurs peuvent consulter la [Documentation développeur](./developer-overview/) séparée pour l'architecture d'exécution, la configuration d'Artis/SceneArtis et Canvas Bridge.

## Choisir un point de départ

| Votre objectif | Commencez ici | Ce que vous apprendrez |
| --- | --- | --- |
| Comprendre Artis et ses domaines d'application | [Premiers pas](./getting-started/) · [Environnements et parcours de lecture](./product-environments/) | En quoi Artis, Agent Studio et les produits hôtes diffèrent |
| Découvrir le canvas et modifier des éléments | [Capacités du canvas Artis](./canvas/) · [Modifier et organiser une composition](./canvas-editing/) · [Fenêtre d'affichage, historique et raccourcis](./canvas-viewport/) | Modes de canvas, édition, fenêtre d'affichage et scène |
| Demander à l’agent de modifier des éléments précis | [Aperçu de la collaboration](./agent-collaboration/) · [Examiner et appliquer les suggestions](./agent-proposals/) | Contexte, revue des propositions, application des modifications et limites de confirmation |
| Créer avec l'espace de travail | [Applications natives IA Artis](./ai-native-apps/) · [Plugins, diapositives et Skills personnalisés](./studio-plugins/) | Projets, conversation, design, médias et plugins facultatifs |
| Créer une page d’inscription que vous pourrez réviser | [Créer une page d’inscription](./studio-file-works/) · [Enregistrer, récupérer et exporter](./studio-delivery/) | Accès aux fichiers, synchronisation, snapshots, conflits, récupération et export |
| Créer une affiche et un prototype interactif | [Tutoriel : d'une idée à un livrable](./studio-quickstart/) · [Consultation créative et confirmation](./studio-creative/) · [Prototypes d'interface, visuels et systèmes de design](./studio-ui-design/) | Consultation, systèmes de design, génération et livraison |
| Configurer Studio et partager le canevas | [Espace de travail, services et projets](./studio-workspace/) · [Collaboration sur le canevas entre fenêtres](./studio-collaboration/) | Services locaux ou distants, état partagé du projet et préférences personnelles |
| Résoudre un problème ou rechercher un terme | [FAQ](./faq/) · [Glossaire](./glossary/) | Dépannage en un seul article ou recherche de concepts produit |
| Intégrer Artis dans un produit | [Aperçu de la documentation développeur](./developer-overview/) · [Référence API](../api/) | Canevas seul, votre propre agent ou espace de travail complet |

## Fenêtres multiples et préférences personnelles

Dans Agent Studio, utilisez la [collaboration sur canvas](./studio-collaboration/) pour synchroniser un même projet entre plusieurs fenêtres, et les [paramètres de l'espace de travail](./studio-workspace/) pour choisir la langue d'affichage, le thème et les notifications de tâches.

## Parcours de lecture suggérés

1. **Nouveaux utilisateurs** : [Premiers pas](./getting-started/) → [Canvas Artis](./canvas/) → [Fenêtre d'affichage, historique et raccourcis](./canvas-viewport/). Découvrez quelles capacités votre produit expose avant d'explorer les opérations du canvas.
2. **Création assistée par agent** : [Artis et collaboration avec les agents](./agent-collaboration/) → [Applications natives IA Artis](./ai-native-apps/) → [FAQ](./faq/). Chaque vue d'ensemble renvoie à des sujets lisibles indépendamment.
3. **Dépannage** : Commencez par la [FAQ](./faq/). Identifiez le workflow concerné (canvas, agent, configuration du service, génération, sauvegarde ou export), puis revenez à son guide si nécessaire.
4. **Intégrer ou étendre Artis** : Commencez par la [Documentation développeur](./developer-overview/) séparée, puis consultez les pages sur Artis, SceneArtis ou Canvas Bridge et la [référence API](../api/).

## Avant de commencer

- Artis est un environnement d'exécution d'édition de canvas basé sur navigateur. Galacean Effects fournit le rendu temps réel et l'environnement d'exécution de scène sous-jacents. Les créateurs travaillent via l'interface du produit hôte ; le traitement d'exécution gère les données de scène. Consultez la documentation développeur pour l'intégration et les données de scène.
- Artis, le SDK Agent et Agent Studio sont des couches distinctes. Le SDK fournit une interface contrôlée de collaboration sur canvas ; Agent Studio combine conversations, édition de canvas, design et workflows multimédias dans une application.
- Le canvas du site public est une démonstration de fonctionnalités, et non l'éditeur complet d'Agent Studio ni une représentation de tous les produits intégrés.
- Les hôtes intégrés configurent leurs propres outils de canvas et types d'éléments. Les comportements de sauvegarde, de récupération et d'export suivent chaque implémentation hôte. Suivez son interface et ses messages.

## Environnements produit

Artis peut être intégré à d’autres produits créatifs. Agent Studio est l’espace de travail créatif natif de l’IA du répertoire `apps` du dépôt. Son interface web se connecte à un App Service local ou distant. Les projets et fichiers restent sur le service connecté ; changer de service ne migre pas les projets. Consultez [Espace de travail, services et projets](./studio-workspace/) pour les modalités de connexion.

Les services d’agent et de génération de médias sont configurés séparément. Les modèles et tâches de génération disponibles dépendent du fournisseur, du modèle et des capacités prises en charge configurés. Les autres produits intégrés utilisent leurs propres services et stockage ; consultez [Environnements et parcours de lecture](./product-environments/).

## Commencer par une tâche complète

Pour créer des fichiers de pages web que vous pourrez continuer à modifier, commencez par le [tutoriel de page événementielle](./studio-file-works/). Pour une affiche et un prototype interactif, suivez le [tutoriel de l’idée à la livraison](./studio-quickstart/), puis explorez la [consultation](./studio-creative/) et les [systèmes de design UI](./studio-ui-design/). Les développeurs peuvent choisir le canevas seul, leur propre agent ou un espace de travail complet dans les [parcours d’intégration](./developer-overview/).
