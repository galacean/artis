# Contrats de données, architecture et exigences d'exécution

Artis combine les données métier, les Commandes/Historique, les interactions de canevas basées sur l'État, la projection Player et l'export de scène au sein d'une même instance. L'hôte prend en charge l'interface utilisateur, les permissions, les téléversements et la persistance réseau ; Artis maintient la cohérence au sein d'une session d'édition. Les États en lecture seule et la lecture sont des contraintes d'interaction, et non une autorisation côté serveur.

## Sources de vérité d'Artis et de SceneArtis

| Mode | Entrée initiale | Source de vérité de l'édition | Sortie de persistance |
| --- | --- | --- | --- |
| `Artis` | `ArtisRunInput` | `items` / `ruler` | `artis.item.getItemSchemas(undefined, true)` + `artis.operations.rulerData` |
| `SceneArtis` | `JSONScene`, URL ou sources multiples | `JSONScene` + `items` / `ruler` | `exportSnapshot()` |

Artis convient aux produits qui possèdent un tableau d'éléments. SceneArtis convient à la réutilisation de sorties Effects, aux scènes multiples et aux variantes de taille. Les deux modes utilisent des Commandes pour maintenir l'Historique et la synchronisation à l'exécution ; ne modifiez pas directement JSONScene, Store et Player simultanément.

## ID et limites d'écriture

Artis dispose d'ID d'éléments métier, d'ID d'éléments d'exécution Effects et d'ID de scène. La sélection publique, les événements, les arguments de Commande et les API d'éléments utilisent les ID métier ; les ID Player sont des mappages d'exécution et ne doivent pas être persistés. Les ID de scène prennent en charge `activeSceneId`, le changement de scène et l'export par scène ; les indices de tableau ne sont valides que pour l'instantané courant.

Acheminez les modifications qui nécessitent annulation, rétablissement et persistance via des Commandes :

```ts
const command = artis.command.execute('item.updateProperty', {
  itemId: 'title',
  property: { position: [280, 180] },
})
await command.completion
```

Les écritures directes dans Store, Player ou les propriétés d'objet n'entrent pas automatiquement dans l'Historique. Attendez `completion` avant de valider sur le serveur des modifications de ressources asynchrones.

## Événements et persistance

- Utilisez `scene.datachange` pour déclencher la persistance, mais appliquez un debounce, un throttle ou une fusion par version, car il peut se déclencher fréquemment pendant le glisser-déposer et les mises à jour asynchrones de ressources.
- Utilisez `item.propertychange` pour le rafraîchissement local du panneau de propriétés et `selection.change` pour l'interface de sélection.
- `SceneArtis`: Le payload de `scene.datachange` est `ArtisData`. Enregistrez l’état d’édition, y compris les règles, avec `exportSnapshot()` et restaurez-le avec `reproduce()`. `exportScene*()` exporte le JSON de lecture sans les règles.
- `exportScene*()` renvoie une copie isolée ; la modifier ne mute pas le Store interne.

## Limite de canevas partagé d'Agent Studio

Agent Studio utilise un document Yjs au niveau applicatif pour synchroniser les fenêtres d'un même projet, la persistance étant gérée par le daemon. Une liaison navigateur projette les éléments partagés dans Artis ; la fenêtre d'affichage, la sélection et les caches de rendu restent locaux. L'annulation suit les modifications initiées dans la fenêtre courante.

Le daemon stocke les documents de canevas, les versions et les reçus de commit conditionnels dans `app.sqlite`. La base de données utilise le schéma 1 et enregistre la source des titres de projet et de conversation. Utilisez un `ARTIS_AGENT_DATA_DIR` distinct pour la vérification en développement ; consultez la [référence du daemon](https://github.com/galacean/artis/blob/HEAD/apps/daemon/README.md) pour le déploiement et le stockage.

Il s'agit d'une intégration Agent Studio, et non d'une prise en charge automatique du multijoueur dans Artis ou dans le Canvas Bridge public. Les hôtes personnalisés implémentent toujours le transport, la persistance, les permissions et la politique d'historique. Les commits de proposition d'Agent Studio vérifient la version enregistrée et le hachage de contenu ; la fusion de modifications manuelles ne contourne pas la validation des propositions.

## Cycle de vie et limites système

La racine de composition `BaseArtis` assemble Item, Command, History, State, Gizmo, Selection, View, Preferences et les fonctionnalités optionnelles. Le Player Effects est une projection à l'exécution. SceneArtis synchronise les modifications vers JSONScene après les Commandes et les annulations/rétablissements. La libération libère le Player, les Gizmos, les écouteurs DOM, les abonnements et les ressources GPU ; une instance ne peut pas être réutilisée après `dispose()`.

Les extensions métier doivent dépendre des API à la racine du paquet, et non du Store, du Renderer, des adaptateurs Player ou du câblage interne. Consultez l'[API Artis](../../api/artis/) pour les types et membres publics.

## Exigences relatives au navigateur et aux ressources

Artis nécessite des modules ES modernes, le DOM, Canvas et WebGL. Montez le conteneur avec des dimensions non nulles avant la construction ; réévaluez la mise en page lorsqu'un conteneur masqué devient visible. Les politiques ou pilotes du navigateur peuvent empêcher la création ou la récupération du contexte WebGL.

Les images distantes, vidéos, polices et ressources JSONScene doivent satisfaire aux exigences CORS et MIME du navigateur. L'hôte doit gérer les délais d'attente des ressources, les solutions de repli, la récupération après perte de contexte, la pression mémoire et la libération. La Browserslist du dépôt est une base de référence statique pour le lint, et non une garantie de compatibilité. Validez les navigateurs, appareils, DPR, conditions réseau et la récupération WebGL réels avant la mise en production.

## Limites des données d'agent et d'application

Les instantanés Canvas publics, les propositions et les résultats sont des contrats de transport sûrs pour JSON, et non une base de données de projet complète. Les instantanés peuvent être tronqués et ne constituent pas des sauvegardes sans perte ; persistez le travail via son contrat de données métier.

La révision Bridge, la version du canevas partagé, la version du brief/d'interaction et la révision d'artefact protègent des limites différentes. Gérez la concurrence et la persistance séparément. Consultez l'[architecture](../developer-ai-native-architecture/) et le [flux de données de Studio](../developer-studio-integration/).
