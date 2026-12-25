# Configurer l'apparence et l'interaction du Gizmo

GizmoConfig règle la largeur des lignes, les couleurs, les pinceaux, les masques, les incréments de zoom et les poignées via une API de configuration distincte de `preferences`. Les définitions intégrées, les valeurs par défaut et les types suivent les exports 2D de `@galacean/effects-plugin-editor-gizmo` et de l’[Artis API](../../api/artis/).

## Valeurs par défaut à la construction

Utilisez `gizmoConfig(definition, partial)` pour combiner une définition avec une surcharge :

```ts
import { Artis, gizmoConfig, maskConfig, viewportNavigationConfig } from '@galacean/artis'

const artis = new Artis(container, {
  gizmoConfigs: [
    gizmoConfig(maskConfig, { brushSize: 30 }),
    gizmoConfig(viewportNavigationConfig, { zoomStep: 0.05 }),
  ],
})
```

Les surcharges réutilisent la sémantique de fusion de `ConfigManager.set` : seuls les champs présents dans la valeur partielle sont remplacés ; les autres champs conservent leurs valeurs par défaut. Plusieurs surcharges pour un même token fusionnent dans l'ordre du tableau. Les surcharges à la construction constituent une base de valeurs par défaut au niveau du produit, et non un verrou.

`preferences` et `gizmoConfigs` sont distincts : le premier stocke les préférences de l'utilisateur final ; le second définit les valeurs par défaut d'interaction et d'apparence au niveau du produit. À l’initialisation, les valeurs `enabled` et `linesVisible` de la règle proviennent de `preferences.ruler`.

## Lecture et mise à jour à l'exécution

```ts
const configs = artis.gizmoManager.configs
const current = configs.get(maskConfig)
configs.set(maskConfig, { brushSize: current.brushSize + 4 })

const off = configs.onChange(maskConfig, change => {
  console.log(change.partial, change.previous, change.current)
})

configs.reset(maskConfig)
off()
```

| API | Comportement |
| --- | --- |
| `get(definition)` | Initialise les valeurs par défaut à la première lecture et renvoie une copie figée en lecture seule |
| `set(definition, partial)` | Fusionne superficiellement la valeur partielle ; n'émet aucun événement lorsque les valeurs sont inchangées |
| `reset(definition)` | Restaure les valeurs par défaut de la définition |
| `onChange(definition, listener)` | S'abonne à un token et renvoie une fonction de désabonnement |

Ne modifiez pas l'objet renvoyé par `get()` ni ses valeurs imbriquées. Les configurations intégrées utilisent principalement TypeScript pour la vérification des champs ; une validation d'exécution supplémentaire n'est effectuée que lorsqu'une définition déclare `validate`.

## Familles de configurations intégrées

Tokens intégrés courants :

| Objectif | Configuration |
| --- | --- |
| Zoom à la molette et panoramique | `viewportNavigationConfig` |
| Affichage de la règle, interaction et magnétisme des repères | `rulerConfig` |
| Limites de la vue, masque externe et zone de sécurité | `viewportOverlayConfig` |
| Présélection, sélection de région et aperçu vidéo | `selectionPreviewConfig` |
| Guides d'alignement pour déplacement/redimensionnement | `selectionSnapConfig` |
| Fil de fer de transformation, poignées, étiquettes et icônes d'élément | `resizeSelectionConfig` |
| Grilles de recadrage et d'extension d'image | `imageCutConfig`, `imageExpandConfig` |
| Masque au pinceau | `maskConfig` |
| Zone d'édition de texte précise pour Sprite | `spriteTextEditConfig` |
| Icônes de retour vidéo/générateur | `iconConfig` |
| Fil de fer de création d'élément | `itemCreateConfig` |
| Shader de chargement | `loadingConfig` |
| Édition des éléments enfants d'effets | `effectsEditModeConfig` |

Utilisez les types de configuration de l'[Artis API](../../api/artis/) pour connaître les champs, valeurs par défaut et types exacts, plutôt que de maintenir un second tableau complet des champs dans le manuel.

## Différence avec SceneArtis

Après la construction, SceneArtis force `viewportOverlayConfig.outerMaskEnabled` à `false`. Une surcharge de ce champ à la construction ne persiste pas. Si le produit nécessite un masque externe, définissez-le via le ConfigManager à l'exécution après avoir créé l'instance.

## Configurations personnalisées

Les Gizmos personnalisés peuvent définir un token préfixé par le domaine métier avec `defineConfig` et l'ajouter à `ArtisOptions.gizmoConfigs`. Des définitions différentes avec le même ID entrent en conflit. Les couleurs des Gizmos intégrés utilisent le format `0xRRGGBBAA` (par exemple, le bleu opaque `0x3B82F6FF`). Les deux derniers chiffres représentent l’alpha : `00` est entièrement transparent et `FF` est opaque. Pour les remplissages semi-transparents, indiquez l’alpha dans la valeur de couleur ; les champs de configuration alpha séparés ne sont plus utilisés. Validez les largeurs de ligne, les distances de détection et les tailles de poignée à différents niveaux de DPR et de zoom.

Consultez [Extensions](../developer-extensions/) pour les recommandations relatives au cycle de vie des Gizmos et States personnalisés.
