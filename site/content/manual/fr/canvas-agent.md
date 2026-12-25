# Intégration de Canvas Bridge

Canvas Bridge est la couche de connexion publique `@galacean/artis-agent-sdk` pour les instantanés, les abonnements, la validation des propositions et l'exécution. Consultez [Connecter votre propre agent](../developer-agent-integration/) pour un exemple d'hôte, ou [revue des propositions](../agent-proposals/) pour le comportement produit.

## Points d'entrée et cycle de vie

| Point d'entrée | Objectif |
| --- | --- |
| `@galacean/artis-agent-sdk` | Point d'entrée navigateur pour Bridge et le protocole |
| `@galacean/artis-agent-sdk/bridge` | API Bridge et types de politique |
| `@galacean/artis-agent-sdk/protocol` | DTO sûrs pour JSON et parseurs sans charger le runtime Artis |

Exécutez Artis avant de créer la Bridge. Au remplacement ou démontage, annulez les requêtes de l’hôte, retirez les abonnements, appelez `bridge.dispose()`, puis libérez Artis. Les propositions tardives d’une ancienne session ne doivent pas toucher un nouveau canevas.

| Méthode | Objectif |
| --- | --- |
| `getSnapshot()` | Relire le contexte actuel avant d'envoyer une tâche |
| `subscribe(listener)` | Suivre le document, la sélection, la fenêtre d'affichage et la disponibilité ; renvoie une fonction de désabonnement |
| `validate(proposal)` | Vérifier l'état et la politique actuels, en renvoyant le statut et les exigences de confirmation |
| `execute(proposal)` | Revalider et exécuter ; n'affiche pas l'interface de confirmation de l'hôte |
| `locate(target)` | Localiser les cibles pertinentes du canevas |
| `dispose()` | Libérer les écouteurs et les ressources de cycle de vie du Bridge |

## Analyser d'abord les entrées externes

Utilisez `parseCanvasCommandProposal()` aux frontières du modèle et du réseau. Signalez les échecs d'analyse plutôt que d'exécuter des charges utiles non vérifiées. Les consommateurs côté backend peuvent également utiliser `parseCanvasSnapshot()` et `parseCanvasCommandResult()`.

La validation renvoie `valid/rejected/stale/unsupported`. Seul `valid` entre dans la décision d'exécution ; obtenez la confirmation de l'utilisateur lorsque `requiresConfirmation` est vrai. La validation n'établit pas le consentement. Consultez la [boucle de l'hôte](../developer-agent-integration/) pour l'analyse, les reçus de rejet et l'exécution.

## Découverte du contexte et des capacités

Un snapshot contient éléments, sélection, vue, révision et capacités et peut être tronqué. Les deltas `document.changed` sont regroupés et temporisés ; la révision avance avant l’attente pour protéger les changements récents. La sélection ne fait pas avancer la révision du document.

`capabilities.commands` croise les commandes Artis enregistrées avec la politique de l'agent. `atomicCommands`, `maxCommands`, l'état en lecture seule et la politique de ressources contraignent davantage l'exécution. N'exposez pas inconditionnellement toutes les commandes du SDK au modèle.

## La politique appartient au SDK et à l'hôte

`CommandAgentMetadata` définit `agentCallable`, `risk`, `changesDocument`, `requiresConfirmation`, `argsSchema` et `resolveTargetIds`. Le registre Artis enregistre, exécute et annule les commandes ; il ne stocke pas la politique d'autorisation de l'agent.

Fournissez des métadonnées personnalisées via `agentCommandMetadata` ; inspectez les éléments intégrés avec `getBuiltInAgentCommandMetadata()`. Résolvez chaque cible de lecture/écriture, y compris les références imbriquées, afin que les vérifications d'existence, de verrous et de lecture seule s'appliquent. Le risque fourni par le modèle ne peut pas affaiblir la politique de l'hôte. Consultez les [extensions Artis](../developer-extensions/).

Utilisez une liste d'autorisation de domaines HTTPS explicite et excluez les jetons, cookies et secrets des arguments. `allowedResourceDomains` contraint les ressources ; il ne remplace pas l'autorisation serveur ni la gestion du cycle de vie des actifs.

## Reçus, concurrence et récupération

Une différence de `baseCanvasRevision` renvoie `stale`. Relisez le contexte et demandez une nouvelle proposition. `execute()` revalide ; des changements pendant la confirmation peuvent empêcher l’exécution. Ne forcez pas une ancienne proposition en modifiant sa révision.

Les reçus contiennent résultats, éléments touchés et snapshot. Un échec peut laisser des changements persistants ou un retour arrière incomplet. Vérifiez `persistent`, `documentDiff` et `recovery` ; `failed` ne signifie pas qu’aucun changement n’a eu lieu.

La mise en cache des reçus est limitée et locale à l'instance. Ne réutilisez pas un `proposalId` pour un contenu différent. L'hôte est responsable de la déduplication durable, de la persistance et du rapport des résultats. Si le rapport échoue, réessayez le reçu avant de répéter une modification appliquée.

Les plans atomiques ne prennent en charge que 2 à 4 commandes synchrones éligibles comme une seule transaction d'historique annulable. Les effets médias externes en sont exclus. Les hôtes multiutilisateurs nécessitent des versions partagées et des validations conditionnelles ; consultez les [limites d'architecture](../developer-ai-native-architecture/).

Lisez l'[API Agent SDK](../../api/agent-sdk/), le [tutoriel agent](../developer-agent-integration/) et l'[implémentation Studio](../developer-studio-integration/).
