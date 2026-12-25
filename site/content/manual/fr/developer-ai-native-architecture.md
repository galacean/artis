# Architecture pour une infrastructure créative native IA

Artis + Agent relie la création en langage naturel et l'édition directe au sein d'une même œuvre. Un agent lit le contexte du canevas, propose des opérations contrôlées ou lance des workflows de génération, et le créateur examine et modifie le résultat. L'état mis à jour devient le contexte de l'itération suivante. Ces mécanismes fournissent une infrastructure pour les produits créatifs natifs IA, de l'expression des besoins à la génération, l'édition et la livraison.

Les couches sont composables. Les packages publics Artis et Agent SDK peuvent être intégrés indépendamment ; Studio dans `apps` illustre un produit complet construit à partir de ceux-ci.

## Couches et responsabilités

![Responsabilités et connexions de l’hôte, du service agent, de Canvas Bridge et d’Artis](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/0XHiQbuNSAoAAAAAQEAAAAgADuimAQFr/original)

> Responsabilités et connexions de l’hôte, du service agent, de Canvas Bridge et d’Artis

L'hôte relie le créateur, le service agent et Canvas Bridge, et détient l'état du projet. Le Bridge expose des capacités de canevas délimitées ; les workflows d'agent appellent les fournisseurs de modèles et de médias selon les besoins.

| Couche | Capacités | Périmètre |
| --- | --- | --- |
| Galacean Effects | Rendu temps réel, scènes et exécution des ressources | Ne détient ni l'autorisation métier ni la gestion de projet |
| `@galacean/artis` | Éléments, interactions, commandes, sélection, historique et captures d'écran | Indépendant des agents ; ne stocke ni les identifiants de modèle ni la politique d'agent |
| `@galacean/artis-agent-sdk` | Protocole Canvas compatible JSON, instantanés, abonnements, validation et exécution | Exclut les API REST/SSE de Studio, les bases de données et les API de médias |
| Produit hôte et service agent | Communication avec le modèle, confirmation, présentation, tâches et persistance | Peut utiliser un backend existant ; doit relier les décisions utilisateur et les reçus |
| Agent Studio | Web, démon local, consultation, UI/médias, projets et fenêtres multiples | Application de référence du dépôt ; son protocole interne n'est pas le SDK public |

## Faire de l'œuvre le contexte de la création ultérieure

Une demande de génération renvoie généralement un résultat. Artis conserve les éléments, la hiérarchie, le texte, les ressources et la sélection afin que les demandes ultérieures puissent cibler l'œuvre : « Modifie uniquement le titre sélectionné et conserve l'arrière-plan. »

Le Bridge expose des instantanés versionnés, des commandes appelables, un état en lecture seule et des limites. Les abonnements notifient l'hôte des changements de contexte ; lisez un instantané frais avant d'envoyer une tâche. Le modèle reçoit des données délimitées fournies par l'hôte plutôt qu'un accès arbitraire au navigateur ou au projet.

La granularité d'édition dépend du résultat. Le texte et les éléments métier peuvent être modifiés individuellement ; les prototypes HTML disposent de leurs propres chemins de révision et d'édition. L'ajout d'une image bitmap ne transforme pas son contenu en éléments structurés.

## Transformer l'intention du modèle en exécution inspectable

![Snapshot, proposition, validation, décision de l’hôte, exécution et reçu](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/tUzPSZmsrJcAAAAAQDAAAAgADuimAQFr/original)

> Snapshot, proposition, validation, décision de l’hôte, exécution et reçu

La boucle typique est la suivante :

1. L'hôte lit un instantané courant et envoie l'objectif à son agent.
2. L'agent renvoie un `CanvasCommandProposal` structuré.
3. L'hôte l'analyse ; le Bridge valide les commandes, arguments, cibles, ressources et révision.
4. L'hôte obtient la confirmation requise ou applique sa politique d'exécution automatique.
5. L'exécution renvoie un `CanvasCommandResult`, que l'hôte enregistre et renvoie à l'agent.
6. L'état mis à jour éclaire le tour suivant ; les échecs, demandes obsolètes et récupérations incomplètes restent explicites.

`valid` signifie que la validation a réussi. Cela ne signifie pas que l'autorisation, l'exécution ou la persistance du projet sont terminées. Le Bridge n'affiche pas de boîte de dialogue de confirmation ; l'hôte doit obtenir les décisions requises avant d'appeler `execute()`.

Les permissions d'agent croisent les métadonnées SDK/hôte avec les commandes Artis enregistrées. L'enregistrement d'une fabrique seule ne l'expose pas à un agent, et les champs `risk` ou de confirmation fournis par le modèle ne peuvent pas affaiblir la politique de l'hôte. Voir [Canvas Bridge](../canvas-agent/).

## Séparer les exigences de la génération

Studio enregistre les exigences et leur provenance dans CreativeBrief, en utilisant des cartes d'interaction pour la collecte et la confirmation. Les scénarios structurés actuels couvrent la conception UI et les images. Les champs ou types de médias génériques n'impliquent pas des adaptateurs de consultation équivalents pour chaque média.

Après avoir posé une question, l'exécution passe à `suspended` jusqu'à l'arrivée de la réponse persistée de l'utilisateur. Les réponses sont liées aux versions actuelles du brief et de l'interaction ; les briefs conservent les hachages et la provenance des faits. Le service déduit l'état de préparation à l'exécution et fournit le contexte créatif correspondant. Une affirmation de confirmation par le modèle ne remplace pas les réponses de l'utilisateur ni les actions directes explicites. Les raccourcis UI et l'expansion du canevas utilisent des chemins d'action directe explicites. Les demandes d'interaction actuelles sont des cartes de collecte ; les réponses soumises peuvent mener à une collecte supplémentaire ou à une exécution plutôt qu'à une séquence fixe carte de collecte → carte de confirmation.

Les mises à jour conditionnelles et une boîte d'envoi de continuation relient les réponses acceptées aux exécutions suivantes. Ces mécanismes protègent l'état de l'application ; ils ne garantissent pas l'idempotence, les remboursements ou l'annulation auprès de fournisseurs externes. Voir [Studio Integration](../developer-studio-integration/).

## Ce que chaque version protège

| Identifiant | Portée | Action de l'hôte |
| --- | --- | --- |
| `canvasRevision` / `baseCanvasRevision` | Instantané et proposition du Bridge | Générer une nouvelle proposition à partir d'un contexte frais en cas d'obsolescence |
| Studio `canvasVersion` / hachage de contenu | Commit du canevas de projet partagé | Vérifier l'état partagé et gérer les conflits d'écriture conditionnelle |
| Version et hachage de l'interaction/du brief | Questions, exigences et autorisation | Rejeter les anciennes confirmations pour de nouveaux plans et dédupliquer les réponses |
| Révision de l'artefact | Historique de l'UI générée | Distinguer les versions prévisualisées et montées |

La mise en cache des reçus de proposition est délimitée et locale à une instance de Bridge. L'hôte détient les enregistrements d'exécution durables et la déduplication entre pages, processus et redémarrages ; le SDK ne garantit pas une exécution exactement-une-fois permanente.

## Combiner édition directe et collaboration

Studio synchronise les modifications de projet avec Yjs tout en conservant les viewports, sélections et annulations propres à chaque fenêtre en local. Les propositions d'agent nécessitent toujours des vérifications de révision et de contenu : l'édition fusionnable ne supprime pas la base de référence de la proposition.

Les commandes synchrones prises en charge peuvent former un plan atomique annulable de 2 à 4 étapes. Il ne s'agit pas d'une transaction globale couvrant les modèles, les fournisseurs de médias et les bases de données. Après un échec, examinez l'instantané du reçu, les changements persistants et l'état de récupération plutôt que de supposer qu'aucun effet ne s'est produit.

Studio démontre actuellement plusieurs fenêtres connectées au même service local. Un produit multiutilisateur exposé à Internet nécessite encore une conception de l'identité, de l'autorisation, de l'isolation des locataires, du stockage des ressources et du déploiement.

## Composer et étendre

| Objectif produit | Intégration | Points d'extension |
| --- | --- | --- |
| Ajouter un canevas éditable | Artis et UI d'outils hôte | Éditeur d'éléments, scènes, ressources et export |
| Connecter un agent existant | Protocole public, Bridge, transport et UI de confirmation | Métadonnées de commande, contexte délimité et workflows hôte |
| Construire un espace de travail créatif | Web/démon de référence, projets et services métier | Runtime, fournisseur, consultation, artefacts et persistance |

Ces mécanismes relient génération, édition, décisions et état via des composants qui peuvent être adoptés indépendamment. Les modèles, interfaces et workflows peuvent évoluer tandis que l'exécution conserve des cibles, une politique et des reçus explicites. Commencez par la [vue d'ensemble développeur](../developer-overview/) et le [tutoriel d'intégration d'agent](../developer-agent-integration/).
