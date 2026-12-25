# Intégrer les scènes SceneArtis

Utilisez `SceneArtis` lorsque l'entrée est un `JSONScene` Galacean Effects, ou lorsqu'une instance doit changer de scène, gérer des variantes de viewport ou contrôler la lecture au niveau de la scène. Pour les `ItemSchema[]` appartenant à l'entreprise, utilisez l'[intégration Artis Canvas](../developer-artis/).

## Intégration minimale

```ts
import { SceneArtis } from '@galacean/artis'
import type { SceneArtisRunInput, spec } from '@galacean/artis'

export async function mountScene (
  container: HTMLElement,
  scene: spec.JSONScene,
): Promise<() => void> {
  const artis = new SceneArtis(container)
  const input: SceneArtisRunInput = {
    sources: [{ url: scene, views: [{ viewSize: [1080, 1920] }] }],
  }
  try {
    await artis.run(input)
  } catch (error) {
    artis.dispose()
    throw error
  }
  return () => artis.dispose()
}
```

Le conteneur doit être monté et avoir des dimensions non nulles. Les URL distantes sont récupérées par le navigateur et doivent autoriser CORS. Passez un objet JSONScene déjà chargé pour éviter une seconde requête.

## Entrées et variantes de viewport

`run()` accepte une ou plusieurs sources :

```ts
type SceneArtisRunInput = {
  sources: SceneSourceInput[]
  activeSceneId?: string
  typeTable?: ArtisItemTypeTable
  showStandardProduct?: boolean
}

type SceneSourceInput = {
  url: spec.JSONScene | string
  ruler?: Partial<RulerSceneData>
  views?: SceneView[]
}
```

Chaque source crée une scène originale. Chaque entrée `views` ajoute une variante de taille, de sorte qu'une source produit `1 + views.length` scènes. `activeSceneId` vaut par défaut la première scène. Utilisez `typeTable` pour lever l'ambiguïté de type pour Generator, Card, Effects et éléments similaires. `showStandardProduct` peut marquer la première scène originale en lecture seule.

| Champ `SceneView` | Description |
| --- | --- |
| `viewSize` | Dimensions du canvas `[width, height]` |
| `safeArea` | Marges internes `[top, bottom, left, right]` |
| `direction` | Direction d'adaptation de taille, `x` ou `y` |
| `tick` | Temps d'échantillonnage transmis à `gotoAndStop` après construction |
| `ruler` | Règle de cette vue ; vide par défaut, sans hériter des repères de la scène d’origine |

Le reflow SizeAdapt est contrôlé par `preferences.sizeAdapt.enabled`, et non par une option `run()`.

## Lecture, changement et édition

| API | Objectif |
| --- | --- |
| `activeScene` / `exportSnapshot().entries` | Lire des copies isolées de la scène active ou de la liste de scènes |
| `switchScene(sceneId)` | Mettre en file un changement de scène et l'inclure dans l'annulation/rétablissement |
| `play(time?)` / `stop(time?)` / `seek(time)` | Lire, arrêter ou positionner la scène |
| `setPlaying(playing)` | Définir la lecture ; appelez d'abord `seek()` lorsqu'un temps est requis |
| `setSafeAreaEnabled(enabled)` | Afficher ou masquer la zone de sécurité |
| `exportScene*()` | Exporter les données JSONScene clonées courantes, sélectionnées ou toutes |
| `recreate()` / `reproduce(input)` | Reconstruire à partir de l'état courant ou d'un instantané capturé |

`switchScene()` renvoie `Promise<SceneSwitchResult>` ; attendez la fin puis vérifiez `result.ok`. Les changements de scène sont mis en file d’attente en interne. N’appelez pas `run()` et `reproduce()` simultanément.

Utilisez `command.execute()` ou `operations` pour modifier les données plutôt que d'écrire dans Store ou dans le Player d'exécution. SceneArtis synchronise les modifications d'Item vers JSONScene, y compris l'annulation/rétablissement.

## Persistance, récupération et libération

Le payload de `scene.datachange` est `ArtisData`. Enregistrez l’état d’édition, y compris les règles, avec `exportSnapshot()` et restaurez-le avec `reproduce()`. `exportScene*()` exporte le JSON de lecture sans les règles. Appliquez un debounce, une fusion ou un suivi des versions aux sauvegardes fréquentes.

```ts
const onDataChange = (): void => queuePersist(artis.exportSnapshot())
artis.on('scene.datachange', onDataChange)
```

Abonnez-vous à `scene.loaded`, `artis.ready`, `artis.error` et `renderer.contextlost` avant `run()`. Appelez `dispose()` et supprimez les écouteurs de l'hôte après des erreurs d'initialisation ou lors du démontage. La lecture et les marqueurs de lecture seule ne remplacent pas l'autorisation de l'hôte.

## Liste de vérification de l'intégration

- `sources`: Fournissez au moins une source ; autorisez CORS pour les ressources distantes ou passez un objet analysé.
- L'ordre de `safeArea` est `[top, bottom, left, right]`.
- Éditez via les Commands/Operations et persistez avec `exportSnapshot()`.
- N'exécutez pas `run()` et `reproduce()` simultanément ; libérez lors du démontage.

Consultez la [référence de l'API Artis](../../api/artis/) pour les types complets.
