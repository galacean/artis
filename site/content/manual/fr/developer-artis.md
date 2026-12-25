# Intégrer le canevas Artis

Artis s'exécute dans le navigateur et nécessite un conteneur monté avec des dimensions non nulles. Cet exemple illustre le cycle de vie minimal : créer une instance, charger des éléments et la libérer.

## Notes d'intégration

- Créez l'instance côté client ; dans une page SSR, attendez que le conteneur soit monté.
- Donnez au conteneur des dimensions stables et non nulles avant la construction.
- Appelez `run()` une fois par instance. Pour remplacer l'intégralité du document, libérez l'ancienne instance et créez-en une nouvelle.
- Utilisez les Commandes/Opérations pour les écritures annulables. Persistez les Schemas métier plutôt que les IDs Player d'exécution.
- Appelez `dispose()` et supprimez les écouteurs d'événements de l'hôte lorsque le composant est démonté ou que la route change.

Pour la sélection de mode et les entrées d'exécution, voir l'[API Artis](../../api/artis/) et le [sujet d'intégration SceneArtis](../developer-scene/).

## Installation et environnement navigateur

```bash
pnpm add @galacean/artis@alpha @galacean/effects-math@1.2.1
```

`@galacean/effects-math` est une dépendance homologue ; utilisez la version déclarée par le paquet. Artis nécessite le DOM du navigateur, Canvas et WebGL. Dans les applications SSR, créez l'instance après le montage du conteneur client. Donnez au conteneur des dimensions stables et non nulles :

```css
.artis-host {
  position: relative;
  width: 100%;
  height: 100%;
  min-width: 1px;
  min-height: 1px;
  overflow: hidden;
}
```

## Intégration minimale

Abonnez-vous aux événements nécessaires avant `run()`. Appelez `run()` une fois par instance ; pour remplacer tout le document, libérez l’ancienne et créez-en une nouvelle.

```ts
import { Artis, ArtisItemType } from '@galacean/artis'
import type { ItemSchema } from '@galacean/artis'

const items: ItemSchema[] = [{
  type: ArtisItemType.TEXT,
  id: 'title',
  name: 'Title',
  property: {
    position: [120, 80],
    width: 320,
    text: 'Hello Artis',
    fontSize: 48,
    fontFamily: 'sans-serif',
    lineHeight: 56,
    color: [0, 0, 0, 1],
  },
}]

export async function mountCanvas (container: HTMLElement): Promise<() => void> {
  const artis = new Artis(container, { enableHistory: true })
  const onReady = (): void => console.info('Artis ready')
  artis.on('artis.ready', onReady)
  try {
    await artis.run({ items })
  } catch (error) {
    artis.dispose()
    throw error
  }

  return () => {
    artis.off('artis.ready', onReady)
    artis.dispose()
  }
}
```

Libérez l'instance si l'initialisation échoue, ainsi qu'au démontage.

## Options de construction

Utilisez `ArtisOptions` pour l'état initial de l'instance. Utilisez l'espace de noms approprié pour les modifications à l'exécution.

| Champ | Valeur par défaut | Rôle |
| --- | --- | --- |
| `background` | Non défini | Arrière-plan `color`, `image`, `chess-board` ou `dot-board` |
| `enableHistory` | `true` | Enregistrer les commandes annulables |
| `maxHistoryLength` | `100` | Limite de l'historique ; doit être un entier supérieur ou égal à 1 |
| `states` / `defaultState` | `[]` / `move` | States supplémentaires et identifiant du State initial |
| `preferences` | Valeurs par défaut intégrées | Préférences initiales de page, d'élément, de règle, de capture d'écran, d'adaptation de taille et de chargement asynchrone |
| `gizmoConfigs` | `[]` | Surcharges Gizmo au niveau produit, fusionnées dans l'ordre du tableau |
| `perf` | `false` | Activer la collecte de performances pendant la construction ; un moniteur reste nécessaire pour recevoir les rapports |
| `fallbackSize` | `[1024, 1024]` | Valeur de repli pour les dimensions de ressource manquantes ou invalides ; les deux valeurs doivent être des nombres finis positifs |
| `fontLoadMaxAttempts` | `3` | Nombre maximal de tentatives de chargement de police, première incluse ; minimum 1 |
| `editGotoPlaying` | `true` | Indique si le Renderer poursuit la lecture après un rafraîchissement d'édition |
| `assetImportProvider` | Non défini | Capacité de téléversement de fichiers et de prétraitement d'Effects fournie par l'hôte |
| `contextRecovery` | Non défini | Callbacks de perte et de récupération du contexte WebGL ; leur définition active la récupération |

`preferences` sont des préférences utilisateur final ; `gizmoConfigs` sont des valeurs par défaut d'interaction produit. Ils ne sont pas interchangeables. Voir [Configuration Gizmo](../developer-gizmo-config/) et l'[API Artis](../../api/artis/).

## Écritures, historique et persistance

Acheminez les modifications devant entrer dans l'historique via `artis.command` ou les méthodes `artis.operations` adossées à des Commandes, et attendez la résolution asynchrone des Commandes `completion` :

```ts
const create = artis.command.execute('item.create', { schemas: [schema] })
await create.completion

const update = artis.command.execute('item.updateProperty', {
  itemId: 'title',
  property: { position: [160, 80] },
})
await update.completion

if (artis.history.canUndo()) artis.history.undo()
```

`artis.command.executePlan()` regroupe deux à quatre commandes synchrones prises en charge en une seule transaction annulable. Le `commandId` de chaque étape détermine l'achèvement et la vérification de type pour `args`. Utilisez `AtomicCommandStep` pour typer un tableau d'étapes et `getAtomicPlanCommands()` pour trouver les commandes prises en charge enregistrées sur l'instance courante.

```ts
artis.command.executePlan([
  { commandId: 'transform.move', args: { itemIds: ['title'], deltaPosition: [24, 0] } },
  { commandId: 'item.setVisibility', args: { itemIds: ['label'], visible: true } },
])
```

Enregistrez à la fois `items`, obtenu avec `artis.item.getItemSchemas(undefined, true)`, et `ruler`, obtenu avec `artis.operations.rulerData`. La modification directe des objets de bas niveau Elements, Items, Store ou Player n'entre pas dans l'historique et peut contourner la synchronisation. `scene.datachange` peut se déclencher fréquemment pendant le glisser-déposer et les mises à jour asynchrones de ressources ; appliquez un debounce, un throttle ou persistez par version.

Les IDs métier peuvent différer des IDs d'exécution Player. Persistez uniquement des IDs métier stables et uniques. Les espaces de noms courants incluent `element`, `operations`, `item`, `command`, `history`, `selection`, `view`, `states`, `gizmos`, `preferences`, `keybinding` et `screenshot`. Consultez la [référence API](../../api/artis/) pour les symboles et types complets.

## Événements, erreurs et récupération

Abonnez-vous à `artis.ready`, `scene.loaded` et aux événements métier avant d'appeler `run()`. Utilisez `scene.datachange` pour mettre en file la persistance et `artis.error` / `artis.warning` pour les diagnostics de l'hôte. Voir [Événements et état](../developer-events/) pour les charges utiles, le timing et le comportement de récupération.

Lorsque `contextRecovery` est configuré, Artis gère la perte et la récupération du contexte WebGL. Les écritures peuvent être bloquées pendant la récupération. `recreate()` renvoie une nouvelle instance ; les écouteurs métier ne migrent pas depuis l'ancienne instance, remplacez donc la référence et reliez-les à nouveau. Attendez que les commandes et le travail asynchrone sur les ressources soient terminés avant la recréation.

## Ressources, captures d'écran et UMD

L'hôte fournit `assetImportProvider` pour les imports locaux d'images, de vidéos et d'Effects. Utilisez `artis.screenshot.generateByItemIds()` pour les captures d'écran partielles. Les HTML Cards sont rastérisées à leur taille courante avant d'être combinées avec d'autres éléments.

### Captures de cartes

Un export d’affiche tient généralement compte de la rotation et du recadrage sur le canevas. Pour annoter un bouton web, capturez la zone visible de la carte au moment du clic. Utilisez `artis.screenshot` dans les deux cas.

```ts
const card = await artis.screenshot.captureCard(id, {
  cardCaptureMode: 'viewport',
  cardPixelRatio: 2,
});

const preview = await artis.screenshot.generateByItemIds(ids, {
  cardCaptureMode: 'viewport',
  onCardCaptureFailure: 'placeholder',
});
```

`captureCard` renvoie une URL de données PNG avant transformation de la scène. Par défaut, avec `fail`, le groupe contenant une carte impossible à capturer renvoie `undefined`. Les autres groupes peuvent être exportés. L’option `placeholder` dessine un symbole d’image manquante au même endroit. `cardCaptureStyle` s’applique uniquement pendant la capture.

Les cartes HTML isolées du SDK nécessitent des scripts et des modules Blob. Avec ESM, conservez `dist/capture/` pour le chargement lors de la première capture. Un hôte Node qui sert ses propres aperçus HTTP peut importer `captureAssets` depuis `@galacean/artis/capture`. Ajoutez le contenu de `bridge` comme script intégré à la fin de la réponse initiale de l’iframe et servez `renderer` comme module JavaScript à cette même URL avec `?__artis_capture=v1`. Appliquez aux deux le contrôle d’accès et la CSP de l’aperçu. Les pages tierces isolées doivent intégrer le script de capture.

Pour les déploiements UMD, chargez d'abord le runtime GE, puis les plugins dans l'ordre des dépendances, et Artis en dernier. `editor-gizmo` dépend des plugins GUI, rich-text et multimédia. Consultez la [référence UMD du paquet](https://github.com/galacean/artis/blob/HEAD/packages/artis/README.md#load-the-umd-build-from-a-cdn) pour les noms globaux et un exemple de script complet. Hébergez vous-même les ressources CDN en production.

### Annoter des objets dans une visionneuse Artis App

Au montage d’une visionneuse de confiance, utilisez la propriété facultative `DocumentContext.annotation`. On peut marquer la diapositive active sur le canevas ou via un bouton de la visionneuse. L’appel à `request()` ouvre un brouillon modifiable. La tâche démarre à l’envoi par l’utilisateur.

```ts
const current = () => ({
  id: pages[index],
  label: title,
  role: 'slide',
  metadata: { page: index + 1, source: pages[index] },
});
const surface = context.annotation?.registerSurface({
  id: 'slides.page',
  hitTest: () => current(),
});
button.onclick = () => surface?.request({ target: current() });
return () => surface?.dispose();
```

Enregistrez une surface par carte et gardez les identifiants stables pour chaque version du document. `hitTest([x, y], signal)` reçoit des coordonnées relatives à la zone visible, de `[0, 0]` en haut à gauche à `[1, 1]` en bas à droite. La réponse peut être asynchrone. Après 350 ms, Artis utilise un repère ordinaire du canevas. Le champ facultatif `rect` exprime gauche, haut, largeur et hauteur dans ces mêmes unités. Limitez `metadata` aux données que l’utilisateur accepte de partager.

Le champ `controls` du résultat permet de proposer une couleur, un curseur, une liste ou un interrupteur. Traitez `preview`, `preview-original` et `reset` dans `applyControl(id, value, phase)` pour prévisualiser, comparer et rétablir. N’enregistrez pas l’aperçu temporaire dans l’œuvre. Le message contient les valeurs initiales et proposées des champs modifiés.

## Liste de vérification de l'intégration

- Le conteneur est monté et possède des dimensions non nulles avant la construction.
- Les IDs d'élément sont uniques et stables ; la persistance métier ne stocke pas les IDs Player.
- Les écritures passent par les Commandes/Opérations ; le travail asynchrone est attendu.
- Les événements de données à haute fréquence sont coalescés.
- Les écouteurs de l'hôte sont supprimés et `dispose()` est appelé au démontage.
- Les imports proviennent de la racine du paquet `@galacean/artis`.

## Ce dont un produit uniquement basé sur le canevas a encore besoin

Le cycle de vie ci-dessus ne nécessite aucun agent, démon, identifiant de modèle ni service de collaboration Studio. Ajoutez vos propres outils, persistance, ressources et export selon vos besoins.

Enregistrez `items` et `ruler` dans votre service, puis transmettez-les à une nouvelle instance via `run({ items, ruler })` lors de la réouverture pour restaurer les éléments métier et les données de la règle. Un événement `scene.datachange` ne prouve pas que le backend a sauvegardé ; gérez le throttling, les requêtes échouées et l'ordre des versions, et affichez l'état de sauvegarde.

Utilisez des URL de ressources stables. Les captures d'écran ne remplacent pas les schémas éditables. Composez les capacités d'export par type d'élément sans introduire de modèle. Par la suite, suivez l'[intégration d'agent](../developer-agent-integration/) pour ajouter un Bridge sans reconstruire la coque du produit.
