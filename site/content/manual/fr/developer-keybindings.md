# Configurer les raccourcis clavier d'Artis

Artis expose `artis.keybinding`, qui associe des combinaisons de touches à des Commandes ou à des gestionnaires personnalisés. Les Commandes peuvent entrer dans l'Historique. Les gestionnaires conviennent aux actions non-commandes telles que l'annulation/rétablissement et la sortie du mode édition, ou aux actions nécessitant un contexte d'exécution.

## Raccourcis intégrés

Le profil par défaut est `default`. `Cmd` est indépendant de la plateforme : il correspond à `metaKey` sur macOS et à `ctrlKey` sur Windows/Linux.

| Commande | Raccourci par défaut | Action |
| --- | --- | --- |
| `edit.undo` / `edit.redo` | `Cmd+Z` / `Cmd+Shift+Z` | Annuler / rétablir |
| `item.delete` | `Delete` | Supprimer les éléments sélectionnés |
| `item.group` / `item.ungroup` | `Cmd+G` / `Cmd+Shift+G` | Grouper / dégrouper |
| `align.left/right/top/bottom` | `Cmd+Shift+L/R/T/B` | Aligner |
| `align.centerH` / `align.centerV` | `Cmd+Shift+E` / `Cmd+Shift+V` | Centrer horizontalement / verticalement |
| `distribute.h` / `distribute.v` | `Cmd+Shift+H` / `Cmd+Shift+Alt+V` | Répartir horizontalement / verticalement |
| `order.bringFront` / `order.sendBack` | `Cmd+Shift+]` / `Cmd+Shift+[` | Mettre au premier plan / envoyer à l'arrière-plan |
| `order.forward` / `order.backward` | `Cmd+]` / `Cmd+[` | Avancer / reculer d'un calque |
| `selection.all` | `Cmd+A` | Tout sélectionner |
| `state.exitToMove` | `Esc` | Quitter le State actuel pour Move |
| `text.exit` | `Esc` pendant l'édition de texte | Quitter l'édition de texte |
| `viewport.zoomIn` / `zoomOut` | `Cmd+=` / `Cmd+-` | Zoom avant / arrière |
| `viewport.resetZoom` | `Cmd+0` | Réinitialiser le zoom |
| `viewport.fit` | `Cmd+Shift+0` | Ajuster la vue au viewport |

`Esc` peut être réutilisé dans des portées mutuellement exclusives : il quitte vers Move en dehors de l'édition de texte et quitte l'édition de texte pendant celle-ci. Lorsqu'un textarea/input a le focus, les liaisons `global` sont ignorées et seules les liaisons `editing` sont autorisées.

## Enregistrer et gérer les liaisons

Enregistrez soit un `commandId`, soit un `handler` :

```ts
artis.keybinding.register({
  id: 'vendor.panRight',
  combo: { key: 'arrowright', alt: true },
  commandId: 'viewport.move',
  args: { deltaX: 16, deltaY: 0 },
})

artis.keybinding.register({
  id: 'vendor.save',
  combo: { key: 's', ctrl: true },
  handler: () => saveCurrentScene(),
  label: 'Save',
})

artis.keybinding.setKey('item.delete', { key: 'x', ctrl: true })
artis.keybinding.disable('item.delete')
artis.keybinding.enable('item.delete')
artis.keybinding.unregister('vendor.save')
```

La sélection d'une commande intégrée active la complétion et la vérification de type pour son `args`. Omettez `args` lorsque la commande accepte un objet vide. Utilisez `KeyBindingSpec<'viewport.move'>` pour préserver les types de paramètres de la commande lors de la déclaration d'une liaison séparée.

La désinscription d'une liaison intégrée la désactive plutôt que de la supprimer ; les liaisons personnalisées sont supprimées. `getAll()` lit les liaisons du profil actif. `on()` s'abonne aux enregistrements, aux changements de touches, à l'état d'activation et aux changements de profil, et renvoie une fonction de désabonnement.

## Conflits et profils

- `register` / `setKey` lève `DuplicateComboError` lorsqu'un autre ID utilise la même combinaison dans la même portée.
- Des portées différentes peuvent réutiliser une combinaison pour des états mutuellement exclusifs tels que Escape.
- Il n'existe pas de dérogation `force` ; désinscrivez ou modifiez d'abord le propriétaire actuel.
- Utilisez `saveProfile(id)`, `switchProfile(id)` et `deleteProfile(id)` pour des profils personnalisés. Le profil `default` ne peut pas être supprimé.

Les dérogations de touches et les états désactivés sont stockés dans localStorage ; le profil actif est stocké séparément. Les environnements sans localStorage, y compris le mode privé ou le SSR, basculent vers un stockage en mémoire. Les gestionnaires et les ID de commandes ne sont pas persistés ; `pauseAll()` est réservé à l'exécution. `artis.keybinding` utilise actuellement `LocalStorageKeyBindingStore` et ne dispose d'aucun point d'injection de stockage personnalisé public.

Les événements clavier proviennent du runtime `Control`. Une liaison correspondante accepte l'événement afin qu'il ne soit pas également distribué aux Gizmos ; un événement non correspondant suit le chemin d'origine (par exemple, espace pour le panoramique).

Consultez la [référence de l'API Artis](../../api/artis/) pour les types complets de `KeyBindingStore` et de liaisons.
