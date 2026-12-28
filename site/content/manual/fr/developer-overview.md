# Aperçu de la documentation développeur

Artis fournit un canevas éditable pour les produits créatifs natifs IA. Le SDK Agent connecte le contexte du canevas et l'exécution contrôlée à un agent. Adoptez le canevas seul, connectez un agent existant ou utilisez `apps` comme référence d'espace de travail complet. Pour les opérations produit, consultez le [tutoriel](../studio-quickstart/).

## Choisir un parcours d'intégration

| Parcours | Composants | Responsabilités de l'hôte | Point de départ |
| --- | --- | --- | --- |
| Canevas seul | `@galacean/artis`, modules UI/export optionnels | Conteneur, éléments, outils, ressources, sauvegarde, cycle de vie | [Intégration Artis](../developer-artis/) |
| Canevas + agent existant | Artis + `@galacean/artis-agent-sdk` | Transport du modèle, UI de confirmation, reçus, sessions, déduplication | [Votre propre agent](../developer-agent-integration/) |
| Application créative complète | Référence `apps/web`, `apps/daemon`, `packages/app-protocol` | Produit, runtimes, workflows, stockage, déploiement | [Intégration Studio](../developer-studio-integration/) |

Un canevas ne nécessite ni modèle, ni daemon, ni protocole de projet Studio. Une connexion d'agent ne requiert pas de workflows UI/média. Les modules d'application complète sont des références de code source, et non des services fournis automatiquement par le SDK public.

## Choisir les paquets selon l’usage

Pour intégrer seulement le canevas, commencez par `@galacean/artis`. Ajoutez l’Agent SDK pour permettre à votre agent de le modifier. Connectez App Service pour enregistrer des projets, partager le canevas ou livrer des fichiers.

| Groupe | Paquet ou CLI | Usage |
| --- | --- | --- |
| `canvas-sdk` | [`@galacean/artis`](../../api/artis/) | Modifier le canevas et les scènes animées dans le navigateur |
|  | [`@galacean/artis-agent-sdk`](../../api/agent-sdk/) | Permettre à l’agent de lire le canevas, valider les propositions et exécuter des commandes |
|  | [`@galacean/export-media`](../../api/export-media/) | Exporter les scènes en vidéo, animation ou image |
| `design-sdk` | [`@galacean/design-system`](../../api/design-system/) | Analyser `DESIGN.md` et générer des thèmes de design |
|  | [`@galacean/design-system-ui`](../../api/design-system-ui/) | Prévisualiser et modifier les thèmes dans React |
|  | [`@galacean/ppt-editor`](../../api/ppt-editor/) | Modifier les diapositives et les éléments SVG dans React |
| `document-sdk` | [`@galacean/artis-document-renderers`](https://github.com/galacean/artis/tree/main/packages/document-renderers) | Fournir des lecteurs de PDF, pages Web, tableaux et modèles 3D pour les cartes |
| `app-service-sdk` | [`@galacean/artis-app-protocol`](../../api/app-protocol/) | Partager les requêtes, événements et formats de fichier entre client et serveur |
|  | [`@galacean/artis-app-client`](https://github.com/galacean/artis/tree/main/packages/app-client) | Se connecter au service de projets, suivre les événements et monter les documents avec `/renderer` |
|  | [`@galacean/artis-app-server`](https://github.com/galacean/artis/tree/main/packages/app-server) | Fournir les services de projet, de collaboration et de tâches avec votre agent |
|  | [`@galacean/artis-workspace`](https://github.com/galacean/artis/tree/main/packages/workspace) | Déclarer et vérifier les fichiers de l’espace de travail et livrer les œuvres ; fournit `artis-workspace` |
|  | [`@galacean/artis-plugins`](https://github.com/galacean/artis/tree/main/packages/plugins) | Activer le design UI, la génération multimédia et les diapositives SVG ; enregistrer outils, modes et lecteurs |
| `cli` | [`@galacean/artis-connect`](../artis-connect/) | Démarrer le service local et associer la page Web à votre agent |

## Relations système

Galacean Effects assure le rendu et l'exécution de scène. Artis gère les éléments, les interactions, les commandes et l'historique. Canvas Bridge lit les instantanés et valide et exécute les commandes autorisées. L'hôte gère les modèles, les décisions utilisateur, les projets et la persistance. Voir [Infrastructure créative native IA](../developer-ai-native-architecture/).

## Ordre recommandé

1. Choisissez un mode de données : Artis pour les éléments métier ; SceneArtis pour les données JSONScene Effects existantes ou l'animation de scène.
2. Initialisez dans un conteneur non nul et connectez l'édition, la sauvegarde et la libération.
3. Ajoutez le contexte Bridge, la validation, la confirmation, l'exécution et le retour de reçu si nécessaire.
4. Ajoutez la génération, la consultation, les artefacts, la collaboration et la récupération selon votre métier. Les versions partagées et l'autorisation hôte nécessitent une conception explicite.

## Références du canevas et des extensions

- [Canevas Artis](../developer-artis/) et [scènes SceneArtis](../developer-scene/)
- [Événements et intégration hôte](../developer-events/) et [contrats de données](../developer-data/)
- [Extensions](../developer-extensions/), [raccourcis clavier](../developer-keybindings/) et [configuration Gizmo](../developer-gizmo-config/)
- [UI de l'éditeur d'éléments](../developer-element-editor/) et [dépannage](../developer-troubleshooting/)
- [Canvas Bridge](../canvas-agent/), [votre propre agent](../developer-agent-integration/) et [Studio](../developer-studio-integration/)

Consultez l'[API Artis](../../api/artis/) et l'[API du SDK Agent](../../api/agent-sdk/) pour les exports. Les commandes se trouvent dans le [guide de développement](https://github.com/galacean/artis/blob/HEAD/docs/developing.md). Vérifiez les versions et les dépendances homologues par rapport aux packages que vous consommez réellement.
