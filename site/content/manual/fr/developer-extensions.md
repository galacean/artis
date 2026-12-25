# Étendre Artis et les interactions avec le canevas

Privilégiez la composition des espaces de noms publics d'Artis. Ne modifiez pas Store, Player, `GizmoManager.activeGizmos` ni le câblage interne. Préfixez les ID d'extension avec l'espace de noms métier, par exemple `vendor.review.set`, afin d'éviter les collisions avec les Commands, States, Gizmos et Configs intégrés.

## Choisir un point d'extension

| Besoin | Point d'extension | Historique |
| --- | --- | --- |
| Stocker des métadonnées métier sur un élément | Command `item.updateExtension` | Annulable |
| Ajouter une action métier annulable | `artis.command.registerCommand` | Défini par le Command |
| Importer des images, vidéos ou Effects locaux | `ArtisOptions.assetImportProvider` + `asset.import` | Annulable |
| Ajouter un type de Card HTML | `artis.htmlCard.registry.register` | Défini par les commandes d'édition de Card |
| Ajouter un State d'outil ou une interaction avec le canevas | `artis.states` + `artis.gizmos` | Le State peut isoler l'Historique |
| Ajouter un raccourci clavier | `artis.keybinding.register` | Dépend du Command lié |
| Gérer un bundle d'extension non déchargeable | Cycle de vie de l'hôte ou `PluginSystem<Artis>` | Défini par l'extension |
| Modifier l'apparence d'un outil intégré | `ArtisOptions.gizmoConfigs` | Non |

Étendez `ArtisItemMap` et appelez `item.registerItemAdapter()` avant `run()` pour ajouter des types d’éléments via le traitement existant des commandes et de l’historique.

### Contrat d’héritage de l’éditeur

Pour créer un éditeur personnalisé, étendez `BaseArtis` et implémentez `createStore()` et `createInstance()`. Un `BaseStore` personnalisé implémente `items` et `unbind()`. Lorsque vous utilisez directement `Artis` ou `SceneArtis`, composez les fonctions via les points d’extension publics.

Réutilisez le déroulement de `run()` de la classe de base. Les hooks de construction s’exécutent dans `super()`, avant l’initialisation des champs de la classe dérivée. Créez des objets State distincts pour chaque instance et appelez la méthode `super` correspondante lorsque vous redéfinissez `prepareGizmo()` ou `onReady()`.

Pour `recreate()`, `createInstance()` doit créer la même variante et réinstaller les extensions de l’instance. Capturez les modifications avant la libération avec `captureRecreationInitializer()`. Libérez les ressources propres à la variante dans `disposeVariantResources()` et renvoyez la Promise de nettoyage.

## Métadonnées et Commands

`ItemSchema.extension` stocke des données métier compatibles JSON qui ne sont pas des propriétés de rendu. Utilisez le Command intégré lorsque la modification doit entrer dans l'Historique, déclencher la synchronisation des données et être réécrite dans le JSON de SceneArtis :

```ts
const command = artis.command.execute('item.updateExtension', {
  itemId: 'title',
  extension: { 'vendor.review': { status: 'approved' } },
  mode: 'merge',
})
await command.completion
```

`merge` fusionne les champs de premier niveau ; `replace` remplace l'objet d'extension entier. Ne stockez pas de nœuds DOM, de fonctions, de références circulaires, d'Items de Player ni de gros objets binaires. `operations.setItemExtension()` et `deleteItemExtensions()` écrivent directement et ne créent pas d'entrées dans l'Historique.

Un Command personnalisé doit capturer son instantané avant exécution et implémenter `execute()`, `undo()` et `redo()`. Enveloppez l'exécution dans une fonction métier typée : l'annotation de paramètre d'une factory personnalisée ne contraint pas les ID de Command sous forme de chaînes arbitraires aux autres sites d'appel. Évitez de remplacer les ID intégrés. Les Commands personnalisés sont enregistrés par défaut dans les traces de diagnostic ; définissez `recordable: false` pour les commandes techniques internes. `cancelBatch()` annule uniquement l'agrégation de l'Historique ; il n'annule pas les commandes enfants déjà exécutées.

## Importer des ressources locales

Les imports locaux de `File` nécessitent un `assetImportProvider` lors de la construction :

```ts
const provider: ArtisAssetImportProvider = {
  async uploadAsset ({ kind, file, signal }) {
    const form = new FormData()
    form.append('kind', kind)
    form.append('file', file)
    const response = await fetch('/api/assets', { method: 'POST', body: form, signal })
    if (!response.ok) throw new Error(`upload failed: ${response.status}`)
    return await response.json() as { url: string }
  },
  async prepareEffect ({ file }) {
    return { file, warnings: [] }
  },
}
```

Transmettez `signal` aux requêtes réseau afin qu'une annulation ou la libération de l'instance puisse interrompre les E/S. Retournez une URL persistante non vide ; ne persistez pas une URL temporaire valide uniquement dans la page courante. La préparation d'Effect peut retourner un fichier de remplacement, des dimensions et des avertissements.

## Cards HTML

Les Card Types associent un `cardType` persisté à du HTML d'exécution et doivent être enregistrés avant de créer l'Item Card correspondant. Les modes de contenu sont `inline`, `dom` et `document` multi-fichiers. Appliquez les mises à jour avec `artis.htmlCard.patch()` ; appelez `refresh()` lorsqu'aucun gestionnaire de patch n'est disponible. Validez le `source` convenu sur les messages d'iframe. Isolez le HTML non fiable dans un bac à sable et assainissez-le avant de l'insérer dans le DOM.

Avant de désenregistrer un Card Type, assurez-vous qu'aucune instance de ce type ne subsiste sur le canevas, puis appelez `artis.htmlCard.registry.unregister(type)`.

## States et Gizmos

Ajoutez des instances de `BaseState` avec `options.states` et choisissez l’identifiant du State initial avec `defaultState`. Les identifiants de State doivent être uniques. `Artis` fournit les outils intégrés `imageCut`, `imageExpand`, `imageMask` et `imageTextEdit`.

Le State gère le cycle de vie de l'outil ; le Gizmo gère le dessin, le test de collision et les entrées. Une extension simple peut enregistrer atomiquement une factory de State et de Gizmo :

```ts
const registration = artis.states.registerBundle({
  gizmos: [['vendor.review-guide', ({ owner }) => new ReviewGuideGizmo(owner)]],
  states: [new BaseState('vendor.review', 'Review', {
    gizmos: ['vendor.review-guide'],
  })],
})

artis.states.activate('vendor.review')
// Leave the bundle's State before disposing the registration.
artis.states.activate('move')
registration.dispose()
```

`registerBundle()` effectue un retour arrière si une étape d'enregistrement échoue. Utilisez explicitement `replace()` pour un ID existant ; ne réutilisez pas d'instances de Gizmo liées à un cycle de vie. Les outils complexes peuvent étendre `BaseState` et implémenter `onEnter/onExit/onSuspend/onResume` ; utilisez `push()/pop()` pour des remplacements temporaires. Consultez l'[API Artis](../../api/artis/) pour l'ordre State/Gizmo, le cycle de vie des outils et les différences avec SceneArtis.

## Cycle de vie des plugins

Composez les plugins produit côté hôte. Les plugins peuvent déclarer des dépendances et implémenter `activate/deactivate` ; désactivez-les avant de libérer Artis. Étendez `BaseArtis` uniquement lors de l'implémentation d'une nouvelle variante de source de données et en maintenant l'intégralité des contrats Renderer, Item, State, Gizmo, événements, récupération et libération.

Consultez [Raccourcis clavier](../developer-keybindings/), [GizmoConfig](../developer-gizmo-config/) et [Événements](../developer-events/) pour les détails d'intégration associés.

## Notes d'implémentation

### Commands personnalisés

Pour les ID de Command intégrés, `registerCommand()` vérifie les arguments de la factory et le type de retour concret par rapport à `CommandRegistry`. Pour les ID personnalisés, annotez la factory avec `(args: Args) => ...` ou `CommandFactory<Args, Result>`.

Un Command personnalisé doit capturer son instantané avant exécution et implémenter `execute()`, `undo()` et `redo()`. Après l'enregistrement, enveloppez l'exécution dans une fonction métier typée :

```ts
type SetReviewArgs = { itemId: string; reviewed: boolean }

function setReviewed (artis: Artis, args: SetReviewArgs): Command {
  return artis.command.execute('vendor.review.set', args)
}
```

L'annotation de paramètre d'une factory personnalisée ne contraint pas les ID de Command sous forme de chaînes arbitraires aux autres sites d'appel. Ne remplacez pas les ID intégrés. Les Commands personnalisés sont enregistrés par défaut dans les traces de diagnostic ; définissez `recordable: false` pour les commandes techniques internes. `cancelBatch()` annule uniquement l'agrégation de l'Historique et n'annule pas les commandes enfants déjà exécutées.

### Import de ressources

Lors du téléversement d'un File local, transmettez `signal` aux requêtes réseau afin qu'une annulation ou la libération de l'instance puisse interrompre les E/S. Retournez une URL persistante non vide ; ne persistez pas une URL temporaire limitée à la page comme ressource métier. La préparation d'Effect peut retourner un fichier de remplacement, des dimensions et des avertissements. Lancez les imports via `asset.import` et attendez leur achèvement :

```ts
const command = artis.command.execute('asset.import', {
  kind: 'image',
  source: { type: 'file', file },
  select: true,
})
await command.completion
```

### Cycle de vie des States et Gizmos

Les transitions de State construisent le graphe complet de Gizmos cible avant de valider les hooks de sortie de l'ancien State et d'entrée du nouveau State. En cas d'échec, l'ancien State et ses Gizmos restent utilisables. Définissez `isolated = true` pour donner aux outils de confirmation/annulation leur propre session d'Historique.

Utilisez `GizmoTool` lorsque les Gizmos doivent partager des instances, des dépendances de construction ou un graphe d'outils dynamique. Privilégiez les graphes d'enregistrement pour les extensions ordinaires, car ils sont plus faciles à composer, à inspecter et à décharger atomiquement. Si un Gizmo a capturé un pointeur, la destruction à l'exécution de l'ancien ensemble est différée jusqu'à la fin de la séquence d'entrée.

## Exposer les commandes d'extension à un agent

L'enregistrement dans Artis et l'autorisation de l'agent sont distincts. Enregistrez une commande exécutable et annulable, puis fournissez la politique via `agentCommandMetadata` de `createArtisCanvasBridge`. Une factory seule n'accorde aucune permission à l'agent, et le code SDK de production ne lit pas les fichiers Skill.

| Champ de métadonnées | Définition côté hôte |
| --- | --- |
| `agentCallable` | Si l'agent peut l'appeler |
| `risk` / `requiresConfirmation` | Politique de risque et de confirmation que le modèle ne peut pas affaiblir |
| `changesDocument` | Si l'exécution modifie le document |
| `argsSchema` | Validation des arguments externes |
| `resolveTargetIds` | Chaque cible de lecture/écriture, y compris les références imbriquées et parent/enfant |

La découverte et l'exécution croisent les métadonnées avec les commandes enregistrées et appliquent les vérifications de cible, de verrou, de lecture seule et de ressources. Utilisez des préfixes métier pour les noms, mais n'inférez pas les permissions ou les écritures à partir de ces préfixes. Consultez [Canvas Bridge](../canvas-agent/) et l'[exemple côté hôte](../developer-agent-integration/).
