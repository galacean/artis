# Créer un produit créatif avec Studio

Agent Studio dans `apps` combine canevas, chat, projets, conception d'interface et services média. Exécutez-le pour bénéficier de l'expérience complète, ou adoptez et remplacez des modules dans un produit existant. Pour une intégration limitée au canevas ou à l'agent, commencez par les [parcours d'intégration](../developer-overview/).

## Exécuter l'application de référence

Installez les dépendances du dépôt comme décrit dans le [guide de développement](https://github.com/galacean/artis/blob/HEAD/docs/developing.md), puis exécutez depuis la racine :

```sh
pnpm dev:agent
```

L'URL Web par défaut est `http://localhost:3001/` ; le démon utilise `http://127.0.0.1:4000`. Configurez un runtime et un modèle, puis tout fournisseur média requis. Un frontend démarré séparément peut pointer vers le service via `VITE_ARTIS_SERVER_URL`.

Le répertoire de données local par défaut est `.aa/`. Des instances de développement indépendantes peuvent utiliser un nouveau `ARTIS_AGENT_DATA_DIR` et des ports démon/Web non conflictuels. N'effacez pas les données existantes pour résoudre des problèmes de schéma ou d'exemple. Gardez les clés, les ressources générées et les conversations hors de Git.

## Carte des modules

Les chemins ci-dessous sont relatifs à la racine du dépôt. Ce sont des guides d'implémentation, et non des points d'entrée de package publics stables.

| Module | Implémentation | Responsabilité à préserver |
| --- | --- | --- |
| Produit et projets | `apps/web/src/app/`, `features/projects/` | Propriété projet/conversation, routage, chargement et erreurs |
| Chat et interactions | `apps/web/src/features/chat/` | Messages en streaming, cartes de questions, propositions, tâches et reçus |
| Intégration du canevas | `features/canvas/use-artis-canvas-bridge.ts`, `use-canvas-proposals.ts` | Cycle de vie, contexte, politique, confirmation et résultats d'exécution |
| Contrats applicatifs | `packages/app-protocol/src/` | Accord client/serveur pour REST, SSE, interactions, média et persistance |
| Exécutions et modèles | `packages/app-server/src/runs/`, `runtimes/`, `providers/` | Ordonnancement, runtimes, annulation, événements ordonnés et appels de modèle |
| Consultation créative | `packages/app-server/src/creative/` | Exigences, provenance, collecte, confirmation, autorisation et continuation |
| Interface et systèmes de conception | `packages/plugins/src/ui-design/`, `apps/design-systems/` | Workflow, révisions d'artefacts, ressources et références de systèmes |
| Génération média | `packages/app-server/src/media/` | Capacités des fournisseurs, tâches, résultats, annulation et erreurs |
| Collaboration et stockage | `apps/web/src/features/collaboration/`, `packages/app-server/src/storage/` | Liaison Yjs, versions partagées, commits conditionnels et données de projet |

`@galacean/artis-agent-sdk` fournit le protocole d’opérations du canevas et la Bridge. L’application et le service partagent `@galacean/artis-app-protocol` ; `@galacean/artis-app-client` fournit le client du navigateur et `@galacean/artis-app-server` le noyau de service avec exécuteurs, espaces de travail et règles d’accès injectables. Les paquets publics ne dépendent pas d’un SDK interne de sandbox. Le daemon local et le backend distinct utilisent la même interface. Consultez le [guide App Service](https://github.com/galacean/artis/blob/HEAD/docs/app-services.md) pour les limites des paquets et le démarrage.

## Suivre une requête créative

1. Le Web attend la synchronisation du canevas, capture un instantané et une version partagée, puis soumet la tâche.
2. Le démon crée une Run. La sortie du runtime devient des événements ordonnés, affichés via SSE.
3. Lorsque des exigences manquent, le service créatif persiste le brief et la question, suspendant la run.
4. La réponse est acceptée conditionnellement par rapport à la version courante. Le service met à jour le brief et l'état de préparation à l'exécution, tandis qu'une outbox de continuation relie la Run suivante.
5. Le Web valide et exécute les propositions de canevas via le Bridge, rapporte les reçus et commit conditionnellement l'état partagé du canevas.
6. Les workflows UI/média renvoient des sorties pour aperçu, réutilisation ou insertion. La génération, le montage, la sauvegarde et l'export restent distincts.

À chaque frontière asynchrone, distinguez l'exécution de la synchronisation de résultat échouée. Relancez la relecture d'événements ou le rapport de reçus plutôt que de supposer qu'une génération ou une modification de canevas doit être réexécutée.

## Remplacer le runtime de modèle

L’interface publique `AgentRuntimeAdapter` s’importe depuis `@galacean/artis-app-server/runtime` et se définit dans `packages/app-server/src/runtimes/types.ts` :

| Interface | Objectif |
| --- | --- |
| `descriptor` / `detect()` | Identité, capacités, disponibilité et choix de modèles |
| `start(input, sink, context)` | Lancement à l'aide du message, du contexte et des informations de run bornées |
| `sink.emit/fail/end` | Persister les événements, erreurs et états terminaux ; utiliser suspended en attente d'interaction |
| Méthodes de gestion contexte/résultat | Recevoir le contexte du canevas et les reçus de commande, de rendu ou d'export |
| `cancel(handle, reason)` | Arrêter les requêtes ou processus, en distinguant annulation, échec et suspension |

Utilisez les implémentations compatibles OpenAI et Codex CLI comme références. Un nouvel adaptateur nécessite des capacités, des budgets, des délais d'expiration, l'annulation, des outils et un retour de résultat, au-delà d'une simple requête de complétion de texte. Les modalités d'entrée du modèle déterminent également si les pièces jointes sont réellement transmises comme entrée visuelle.

## Étendre les scénarios créatifs et les compétences

Le service créatif partagé fournit le scénario d’image ; les autres scénarios sont enregistrés par des plugins. Les plugins valident les champs, interprètent les réponses et décident quand poursuivre. L’hôte gère les autorisations, les versions, la suspension et la reprise. `CreativeScenarioId` est une chaîne extensible ; les scénarios intégrés actuels comprennent `image` et `ui-design`. Le protocole de UI Design se trouve dans `packages/plugins/src/ui-design/protocol.ts`.

Les Skills généraux se trouvent dans `skills/` ; les Skills métier officiels sont distribués avec `packages/plugins`. À chaque exécution, l’hôte fournit les outils et instructions actifs. Les Skills installés par l’utilisateur contiennent uniquement du texte. Le navigateur affiche les modes et lecteurs selon les déclarations des plugins. Consultez [Plugins](../studio-plugins/).

Pour des capacités de canevas personnalisées, utilisez les [extensions Artis](../developer-extensions/) et le [Canvas Bridge](../canvas-agent/) sans ajouter de scénario créatif ni adopter l'intégralité du protocole applicatif.

## Intégrer les artefacts média et UI

Les fournisseurs média déclarent les types de sortie et les capacités des modèles et gèrent les requêtes, les résultats stockés et les URL accessibles. La prise en charge des images seule n'implique pas la prise en charge des références, masques ou extensions. Rejetez les requêtes non prises en charge à la frontière. L'acceptation et la facturation par le fournisseur ne peuvent pas toujours être annulées par une annulation ; évitez les resoumissions automatiques ambiguës.

Les workflows UI gèrent les prototypes, les visuels, les systèmes de conception et l'historique des artefacts. Préservez les aperçus, l'insertion explicite, la sélection de version, l'état de montage et l'export. Liez les systèmes sélectionnés à une révision/un hash : rechercher le dernier système par nom peut modifier une tâche confirmée.

Remplacez le service de ressources par votre stockage selon vos besoins, en adaptant l'upload, le contrôle d'accès, CORS, les domaines autorisés et les ressources d'export. Un chemin de système de fichiers du démon n'est pas une URL de téléchargement frontend.

## Persistance, collaboration et récupération

L'état Yjs du canevas réside actuellement dans SQLite avec des métadonnées de version et des reçus de commit conditionnel traités dans les transactions correspondantes. Les messages, événements de run et ressources générées ont leur propre stockage. Migrer uniquement le JSON des éléments ne préserve pas les projets, les interactions ou la sémantique des tâches.

Avec une autre base de données ou un autre service de collaboration, définissez les révisions partagées, la gestion des doublons, l'origine des opérations, les requêtes de récupération et les reçus durables. Gardez les sélections et les viewports indépendants, et empêchez les propositions obsolètes de remplacer des modifications plus récentes.

SSE reprend à partir des numéros de séquence d'événements ; les questions en attente sont rechargées depuis l'état persisté. Continuer un brouillon UI, régénérer un média et resoumettre un reçu d'exécution sont des actions de récupération distinctes et nécessitent une présentation distincte.

## Déploiement et vérifications d'intégration

Le démon cible un espace de travail local en boucle locale, avec des vérifications Host/Origin, de chemin de projet et de jeton d'outil à courte durée de vie. Un déploiement Internet nécessite en outre une identité, une autorisation de projet, une isolation multi-tenant, des ressources partagées, une gestion des secrets, des services de tâches et une politique réseau. Changer l'adresse d'écoute ne fait pas de lui un service multi-tenant de production.

Vérifiez que le chat ordinaire ne modifie pas le canevas ; que la confirmation requise précède l'exécution ; que les échecs de rapport ne répètent pas les actions appliquées ; que les propositions obsolètes préservent les modifications plus récentes ; que le rafraîchissement recharge l'état persisté ; et que la génération, le montage et l'export ont des états de succès distincts.

Consultez le [tutoriel produit](../studio-quickstart/), l'[architecture](../developer-ai-native-architecture/) et le [dépannage développeur](../developer-troubleshooting/).
