# Dépannage pour les développeurs Artis

Vérifiez d'abord que le cycle de vie de l'instance est valide, puis utilisez les symptômes et les événements pour localiser l'étape défaillante. Les ressources du navigateur et les autorisations de l'hôte peuvent échouer en dehors d'Artis lui-même.

## Vérifications rapides

1. Le conteneur est monté et possède des dimensions non nulles au moment de la construction.
2. Les imports proviennent de la racine du package `@galacean/artis`.
3. N'appelez pas `run()` / `reproduce()` simultanément ; attendez la résolution des promesses et de la Command `completion`.
4. Les URL des ressources sont accessibles en cross-origin depuis la page courante et utilisent des formats et types MIME valides.
5. Appelez `dispose()` et supprimez les listeners de l'hôte lors d'un changement de route ou du démontage.

## Problèmes de taille du conteneur

Artis lit les dimensions du conteneur lors de l'initialisation. Un conteneur non monté, un parent non mis en page, `display: none` ou une hauteur de parent indéfinie peuvent entraîner des dimensions nulles.

- Vérifiez `container.getBoundingClientRect()` avant la construction.
- Donnez des dimensions explicites aux éléments parents ; réévaluez le viewport lorsqu'un panneau masqué devient visible.
- Utilisez les API publiques de viewport au lieu de modifier les internes du Player.

## Chargements bloqués ou changements de scène échoués

Une instance ne doit avoir qu'une seule opération de chargement ou de récupération en cours. Ne démarrez pas un autre `run()` ou `reproduce()` avant que l'opération précédente ne soit terminée. Pour le changement de scène SceneArtis, inspectez le résultat `switchScene()` et les événements `scene.loaded` / `artis.error`. Ne continuez pas à modifier un Player incomplet.

## Échecs de chargement d'image, vidéo, police ou JSONScene

Utilisez le panneau Réseau du navigateur pour vérifier le statut de la réponse, le CORS après redirections, les types MIME, le format de police et les références `dataPath` / resource-pool du JSONScene. Conservez la dernière version réussie afin qu'un état intermédiaire défaillant n'écrase pas les données du serveur.

## Une commande se termine mais une ressource échoue toujours

Un `completion` résolu ne garantit pas que toutes les ressources ont été chargées. Par exemple, les échecs de médias ordinaires dans `item.create` conservent la sémantique de résolution, tandis que la construction d'une scène Frame intégrée peut encore être rejetée. Après la fin, inspectez les `failure` / `failures` de la commande. Si un lot est rejeté prématurément, d'autres tâches de ressources peuvent encore être en cours.

Les détails peuvent inclure `code`, `stage`, `itemId`, `assetType`, ainsi que les `status`, `statusText`, `resourceUrl` et `requestUrl` facultatifs. Utilisez-les pour distinguer les erreurs HTTP, la ressource d'origine et l'URL de requête réelle. Ne déduisez pas le succès d'un import à partir du seul état de la Promise. Les échecs de création émettent également `item.errorCreate` ; voir [Événements](../developer-events/).

## Annuler/Rétablir ne fonctionne pas

Les écritures persistantes doivent passer par `artis.command.execute()` ou par `artis.operations` adossé à une Command. Les écritures directes dans le Store, le Player, les Items ou les objets d'exécution n'entrent pas automatiquement dans l'History. Utilisez le mécanisme batch/Command existant pour les actions par lot et n'enregistrez qu'après la fin des ressources asynchrones.

## Problèmes d'interaction ou de capture d'écran des cartes HTML

Confirmez que le Card Type est enregistré, que l'hôte n'a pas surchargé les `pointer-events`, `z-index` ou `transform` de l'overlay, et que le nettoyage s'exécute au re-rendu et sur `dispose()`. Attendez la promesse de rendu/capture avant de prendre une capture d'écran. Ne déplacez pas directement les nœuds internes de l'overlay.

## Perte de contexte WebGL

Écoutez `renderer.contextlost` et `renderer.contextrestored`. Suspendez les écritures dépendant du Player pendant la perte et affichez un état de récupération. Si vous utilisez `await artis.recreate()`, remplacez la référence par l'instance retournée et reliez à nouveau les listeners de l'hôte. Une instance ne peut pas être réutilisée après `dispose()`.

## Signaler un problème reproductible

Indiquez les versions d'Artis/Effects/Gizmo/navigateur, le mode Artis ou SceneArtis, les dimensions du conteneur, le type d'URL de ressource, l'ordre des événements pertinents et la dernière opération réussie. Joignez un `ItemSchema` / JSONScene minimal et assaini ; ne téléversez pas d'assets métier complets ni de jetons d'accès.

## Diagnostiquer l'intégration d'Agent et de Workflow

| Symptôme | À vérifier en premier |
| --- | --- |
| Une commande enregistrée est absente | Les métadonnées `agentCallable` et l'intersection avec les capacités enregistrées |
| Une proposition valide ne s'exécute pas | La confirmation de l'hôte, l'appel d'exécution et la liaison de session courante |
| L'exécution devient obsolète | Les modifications pendant la confirmation et les changements de version partagés ; actualisez le contexte |
| Le canvas a changé mais l'agent attend | Le reçu durable et le reporting, avant de refaire l'action |
| Un média ou l'UI est indisponible | Le fournisseur indépendant, les capacités, l'autorisation, l'état du workflow/de l'artefact |
| Les questions ou résultats disparaissent après actualisation | Les requêtes persistées, le rejeu d'événements, la continuation/outbox |

Utilisez la corrélation proposition/run pour le diagnostic, sans secrets ni contenu utilisateur sensible. Voir [architecture](../developer-ai-native-architecture/) pour les frontières et [intégration Studio](../developer-studio-integration/) pour les modules applicatifs.
