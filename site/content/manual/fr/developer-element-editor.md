# Intégrer l'interface utilisateur de l'éditeur d'éléments

`@galacean/design-system-ui` fournit des formulaires React et des aperçus HTML. `@galacean/design-system/element-editor` fournit des schémas indépendants du framework, des liaisons de champs et des transactions d'édition. L'hôte gère la portée de sélection, l'historique global, les autorisations et la persistance du document.

## Sélectionner les éléments métier

Définissez les champs modifiables et la portée de sélection avec `ElementEditorSchema` ; il n'est pas nécessaire de modifier le panneau intégré du package. Exemple pour les éléments SVG :

```tsx
import { useEffect, useState } from 'react'
import { SchemaElementEditor } from '@galacean/design-system-ui'
import type { ElementEditorSchema } from '@galacean/design-system/element-editor'
import type { Artis } from '@galacean/artis'

const schema: ElementEditorSchema = {
  id: 'my-svg-editor',
  selection: { namespace: 'svg', excludeSelector: 'defs, clipPath, mask, symbol, metadata' },
  sections: [{ title: 'Appearance', fields: [
    { key: 'fill', label: 'Fill', control: 'color', binding: { kind: 'style', property: 'fill' } },
    { key: 'strokeWidth', label: 'Stroke width', control: 'number', min: 0,
      binding: { kind: 'attribute', name: 'stroke-width' } },
  ] }],
}

export function SvgEditor ({ artis, cardId }: { artis: Artis; cardId: string }) {
  const [element, setElement] = useState<Element | null>(null)
  useEffect(() => {
    const targeting = artis.htmlCard.elementTargeting
    const off = targeting.on('selectionchange', selection => setElement(selection?.element ?? null))
    const entered = targeting.enter(cardId, { ...schema.selection, selectableRoot: 'body' })
    if (!entered) off()
    return () => { off(); if (entered) targeting.exit() }
  }, [artis, cardId])
  return <SchemaElementEditor schema={schema} element={element} />
}
```

Les règles de sélection s'appliquent de manière cohérente aux clics/survols dans l'iframe, au hit testing de l'hôte, à `select()` par programmation et à la validation des messages retournés. La mise à jour des règles d'une carte recrée sa session de sélection. Attribuez des espaces de noms explicites aux flux métier HTML et SVG, et incluez des sélecteurs d'inclusion/exclusion.

## Champs et liaisons

Les champs peuvent déclarer `key`, `label`, `control` et `binding`, ainsi que `options`, `min/max/step`, `defaultValue`, `validate` et `visibleWhen`.

| Liaison | Comportement |
| --- | --- |
| `{ kind: 'style', property }` | Lit/écrit le CSS auteur ou calculé ; peut se rabattre sur le CSS inline lorsque Tailwind ne peut pas exprimer une valeur |
| `{ kind: 'attribute', name }` | Lit/écrit l'attribut exact et préserve la casse ; `null` ou une chaîne vide le supprime |
| `{ kind: 'text' }` | Modifie le texte feuille ; rejette les écritures lorsque des éléments enfants existent afin de préserver la structure |
| `{ kind: 'handler', name }` | Délègue à un `ElementEditorFieldHandler` enregistré par l'hôte |

Utilisez `number` pour les valeurs sans unité et `length` pour les longueurs CSS. Un champ `length` peut définir des unités, des préréglages et une valeur par défaut personnalisée ; les mots-clés tels que `auto` sont des préréglages, pas des unités. Préservez `calc()`, `var()` et les valeurs qui ne peuvent pas être analysées de manière sûre au lieu de les écraser silencieusement.

N'affichez une suggestion de Token que pour une correspondance exacte. N'écrivez un Token, une valeur fixe ou une valeur détachée qu'après un choix explicite de l'utilisateur. Transmettez l'intention d'édition, par exemple `tailwindClassToken` et `detachToken`, via la transaction ; n'envoyez pas uniquement la valeur CSS finale.

## Historique et persistance

`SchemaElementEditor` fournit par défaut l'annulation, le rétablissement et la réinitialisation locaux. Pour un historique à l'échelle de l'hôte, passez `onMutation(mutation)` et laissez l'hôte appeler `undo/redo` ; définissez `showActions={false}` pour masquer les contrôles locaux. N'enregistrez pas de nouvelle entrée d'historique lorsque `changed` est false.

Pour les flux simples, passez un `schema` et `element`. Pour préserver une session à travers les changements de sélection ou les démontages de panneau, laissez l'hôte créer et mettre en cache `createElementEditorSession()` ; ne créez pas de nouvelle session à chaque rendu. Gardez le schéma stable pendant une session et modifiez `schema.id` / `sessionKey` explicitement lorsque les champs ou les règles de sélection changent.

La persistance appartient à l'hôte. Pour les documents HTML, sérialisez le document canonique complet plutôt que d'enregistrer uniquement les valeurs de formulaire, ce qui perdrait l'arbre SVG/DOM. Incluez les opérations d'annulation/rétablissement renvoyées par le chargement asynchrone des polices dans la transaction de l'hôte.

## Contrôles personnalisés et polices

Enregistrez `ElementEditorFieldHandler` pour les champs complexes. Les contrôles personnalisés utilisent `renderField()` et appellent `onInteractionEnd()` après un glisser/saisie continu pour clôturer le groupe d'historique.

Dans `HtmlElementQuickEditPanel`, `renderField` remplace le contrôle d’une ligne de style ordinaire et `getFieldOptions` définit le texte indicatif, la lecture seule de l’opacité en ligne et le callback d’annulation. Dans `ElementEditorFieldControl`, `dropdown` active une liste déroulante pour les champs de sélection et `opacityInputReadOnly` rend la saisie d’opacité en ligne d’un champ de couleur accessible en lecture seule.

Les choix de polices proviennent des bibliothèques de polices de l'hôte et des polices système. Utilisez `prepareElementFont()` avec le `resolveStylesheets` de l'hôte pour charger les polices web. Appliquez les styles uniquement après un chargement réussi ; en cas d'échec, supprimez les feuilles de style nouvellement ajoutées et préservez la valeur d'origine. L'hôte configure les URL de polices, les proxys et la persistance ; le SDK n'intègre pas de domaines métier.

## Liste de vérification de l'intégration

- Les portées de sélection HTML/SVG sont isolées et la sélection au pointeur correspond à `select()` par programmation.
- L'ouverture du formulaire, la lecture des valeurs par défaut et le changement d'éléments n'écrivent pas dans le DOM.
- Les éditions, les transactions par lots, l'annulation/rétablissement et la réinitialisation restaurent les valeurs et les liaisons de Token.
- Les attributs non liés sont préservés et les écritures de texte ne peuvent pas remplacer des éléments ayant des enfants.
- Après l'enregistrement et la réouverture du document complet, l'arbre de nœuds, les attributs et les styles restent intacts.
