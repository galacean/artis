# Événements Artis et intégration hôte

Les événements Artis de premier niveau suivent la convention de nommage `<domain>.<action>`. `BaseArtisEvents` est partagé par Artis et SceneArtis ; Artis standard expose également des événements d'État d'édition. Consultez l'[API Artis](../../api/artis/) pour les types de charge utile complets.

## S'abonner et nettoyer

Abonnez-vous avant `run()` lors de l'observation de l'initialisation ou du chargement. Passez la même référence de fonction à `on()` et `off()`. Au démontage, supprimez les écouteurs hôtes avant d'appeler `dispose()`. L'instance nettoie ses propres abonnements ; l'hôte doit également vider les fermetures, les minuteries et les files de persistance.

```ts
import type { Artis, ArtisEvents } from '@galacean/artis'

export function bindEditorEvents (artis: Artis): () => void {
  const onSelection = (ids: ArtisEvents['selection.change'][0]): void => {
    updateSelectionPanel(ids)
  }
  const onReady = (): void => hideEditorLoading()

  artis.on('selection.change', onSelection)
  artis.on('artis.ready', onReady)
  return () => {
    artis.off('selection.change', onSelection)
    artis.off('artis.ready', onReady)
  }
}
```

`artis.init` se déclenche de manière synchrone pendant la construction, avant que les appelants ne reçoivent généralement l'instance. Utilisez `artis.ready` pour l'initialisation de l'application.

## Persistance et UI locale

`scene.datachange` se déclenche après la synchronisation des commandes, les mises à jour asynchrones des ressources et les annulations/rétablissements. Il peut se déclencher fréquemment pendant le glissement. L’événement transmet `ArtisData`. Consultez le [guide des données](../developer-data/) pour enregistrer l’état d’édition.

Appliquez un debounce, un throttle ou écrivez par version au lieu d'émettre une requête réseau pour chaque événement. Séparez les mises à jour de l'UI locale de la persistance complète : utilisez `item.propertychange` pour les panneaux de propriétés, `selection.change` / `selection.preselectchange` pour la sélection et le survol, et `view.transform` pour le zoom et la translation.

## Historique, erreurs et récupération WebGL

`history.change` signale l'exécution, l'annulation, le rétablissement et d'autres changements d'historique. Les charges utiles de `item.dragstart`, `item.drag` et `item.dragend` sont des chaînes de type d'interaction, et non des ID d'élément ; interrogez les API de sélection pour les éléments sélectionnés.

`artis.error` représente un échec réel et inclut un instantané de diagnostic. `artis.warning` signifie que le runtime s'est dégradé et a continué ; ne les traitez pas avec la même politique d'erreur. `renderer.contextlost` et `renderer.contextrestored` signalent la récupération WebGL ; l'événement restauré peut inclure des échecs de synchronisation. Lorsque l'option de constructeur `contextRecovery` est activée, ses callbacks conviennent à l'orchestration de la récupération, tandis que les événements de rendu de premier niveau conviennent aux mises à jour de l'UI.

| Événement | Charge utile | Objectif |
| --- | --- | --- |
| `artis.ready` | Aucune | L’instance est prête à être utilisée. L’événement se déclenche avant la résolution de `run()`. |
| `scene.loaded` | Aucune | Scène du lecteur chargée ; peut se déclencher à plusieurs reprises lorsque SceneArtis change de scène |
| `scene.datachange` | `ArtisData` | Données éditées modifiées |
| `selection.change` | `string[]` | ID d'éléments métier sélectionnés |
| `selection.preselectchange` | `string \| undefined` | Présélection au survol modifiée |
| `item.propertychange` | `{ id, propertyKeys }` | Élément et champs modifiés |
| `history.change` | `HistoryOperation` | État de l'historique modifié |
| `renderer.contextlost` | Aucune | Contexte WebGL perdu |
| `renderer.contextrestored` | `{ syncFailures: string[] }` | Récupération du contexte et résultat de synchronisation |
| `artis.error` / `artis.warning` | Données de diagnostic | Traiter les échecs et les problèmes récupérables séparément |
| `font.loadfailed` | `FontLoadFailedEventInfo` | Récupération après l'échec de toutes les tentatives de chargement de police |

`item.errorCreate` s'applique uniquement aux échecs de ressources lors de la création d'éléments. L'état d'erreur est défini et le chargement reste actif lorsqu'il se déclenche. L'état d'erreur est propre au runtime et n'est pas enregistré dans le Schéma ; le texte d'erreur personnalisé est enregistré. Avant d'appliquer un repli de police, vérifiez que l'élément existe toujours et que les valeurs de police n'ont pas changé. Utilisez la même commande afin qu'un repli tardif ne puisse pas écraser une édition utilisateur ultérieure.

`item.errorCreate` et `font.loadfailed` peuvent inclure un statut HTTP et des URL de ressources facultatifs. Les commandes exposent également `failure` / `failures` (`CommandFailureInfo`) avec l'étape, la classification, l'élément et le contexte de la requête. Les échecs de médias ordinaires ne rejettent pas nécessairement `completion` ; inspectez les diagnostics avant de persister ou de signaler un succès. Consultez [Dépannage des échecs de ressources](../developer-troubleshooting/).

## Événements propres à Artis

Artis standard expose également des événements d'État et d'édition d'image :

| Événement | Charge utile | Objectif |
| --- | --- | --- |
| `state.change` | `previousState, currentState, source` | État d'édition modifié |
| `image-cut.change` | `{ box: Box2 }` | Limites en pixels du recadrage d'image modifiées |
| `image-expand.change` | `{ box: Box2 }` | Limites en pixels de l'extension d'image modifiées |

`source` est le contexte hôte transmis à `states.activate/push/pop`. L'État initial s'active pendant la construction, de sorte que les consommateurs externes ne reçoivent généralement que les transitions ultérieures.

SceneArtis ne transmet pas ces événements d'État de premier niveau. Abonnez-vous à l'API publique `StateManager` uniquement lors de l'implémentation d'extensions avancées d'État/Gizmo :

```ts
artis.states.on('stateChange', onStateChange)
return () => artis.states.off('stateChange', onStateChange)
```

La lecture, l'arrêt et le changement de scène en lecture seule peuvent également déclencher des événements StateManager. Consultez l'[API Artis](../../api/artis/) pour la forme complète des événements.

## Récupérer après un échec de chargement de police

`fontLoadMaxAttempts` vaut trois tentatives par défaut, y compris la première requête. `font.loadfailed` ne se déclenche qu'après l'échec de toutes les tentatives. Après avoir résolu une URL de repli, exécutez la même commande de police et attendez son `completion` :

```ts
artis.on('font.loadfailed', async info => {
  const item = artis.item.getArtisItem(info.itemId)
  if (item?.type !== ArtisItemType.TEXT ||
      item.property.fontFamily !== info.fontFamily ||
      item.property.fontUrl !== info.fontUrl) return

  const fontUrl = await resolveFallbackFont(info)
  const current = artis.item.getArtisItem(info.itemId)
  if (current?.type !== ArtisItemType.TEXT ||
      current.property.fontFamily !== info.fontFamily ||
      current.property.fontUrl !== info.fontUrl) return

  const command = artis.command.execute('item.setFontFamily', {
    itemId: info.itemId,
    fontFamily: info.fontFamily,
    fontUrl,
  })
  await command.completion
})
```

Revérifiez l'élément et les valeurs de police avant d'appliquer un repli asynchrone afin qu'une réponse tardive ne puisse pas écraser une édition ultérieure. Ne révoquez pas une URL `blob:` tant que l'annulation/rétablissement peut encore y faire référence.

## Événements sur d'autres objets

Ce ne sont pas des événements Artis de premier niveau :

- Événements de progression et d'achèvement sur `artis.operations.exporter`.
- Événements StateManager `stateChange`, `transitionError` et événements de registre sur `artis.states`.
- Callbacks `activate/deactivate` d'un `PluginSystem` personnalisé.
- Événements DOM natifs, Effects Player et Gizmo personnalisés.

## Différences entre Artis et SceneArtis

Artis standard transmet `state.change`, `image-cut.change` et `image-expand.change`. SceneArtis ne transmet pas ces événements de premier niveau ; les extensions avancées d'État/Gizmo peuvent s'abonner à `sceneArtis.states`. Privilégiez les espaces de noms publics et les événements partagés pour la lecture, le chargement de scène et les modifications de données.

Consultez [Extensions et interactions](../developer-extensions/) pour les raccourcis clavier et l'intégration État/Commande, et l'[API Artis](../../api/artis/) pour les types d'événements complets.

## Connecter les événements au contexte de l'agent

Les événements du canevas déclenchent le contexte hôte et les files d'enregistrement ; Bridge `subscribe()` fournit des modifications normalisées. Lisez un instantané récent avant une tâche et traitez son accusé de réception ensuite. Les événements de sélection/vue n'établissent pas l'enregistrement, et chaque événement ne doit pas démarrer une nouvelle tâche de modèle.

Au démontage, annulez les requêtes hôtes en cours, désabonnez-vous, libérez le Bridge, puis libérez Artis. Reliez à nouveau après la reconstruction et empêchez les anciennes réponses d'atteindre le nouveau canevas. Consultez [intégration de l'agent](../developer-agent-integration/).
