# Fenêtre d'affichage, historique et raccourcis

Les contrôles de la fenêtre d'affichage modifient la façon dont vous visualisez le canevas ; ils ne modifient pas directement les éléments. L'historique d'édition vous permet d'annuler ou de rétablir les modifications enregistrées par le produit.

## Panoramique et zoom

Utilisez les contrôles de zoom pour agrandir ou réduire le canevas et le panoramique pour afficher une autre zone. **Ajuster le canevas** affiche la composition globale ; **Centrer sur la sélection** amène les éléments sélectionnés dans le champ de vision. Dans Agent Studio, le menu de zoom supérieur propose 50 %, 100 %, 150 % et 200 %, et les boutons plus/moins ajustent le zoom par pas de 5 %. Les hôtes intégrés placent ces contrôles selon leur propre interface. Le zoom modifie la fenêtre d'affichage, pas les dimensions des éléments ; le panoramique déplace la zone visualisée.

Si vous ne trouvez pas un élément, utilisez d'abord **Ajuster le canevas**. Pour inspecter uniquement la sélection actuelle, choisissez **Centrer sur la sélection**. La réinitialisation du zoom ne déplace ni ne supprime les éléments.

## Annuler et rétablir

Annuler et rétablir inversent ou restaurent les commandes enregistrées dans l'historique d'édition. Dans Agent Studio, les tâches générées et le chargement de ressources externes ne sont pas enregistrés comme des commandes de canevas annulables individuelles. Les hôtes intégrés définissent leur propre portée d'historique. Vérifiez le canevas avant d'annuler de manière répétée afin d'éviter de revenir sur des modifications non liées.

Dans Agent Studio, utilisez les boutons d'annulation/rétablissement supérieurs ou leurs raccourcis. L'application d'une proposition d'agent modifie le canevas. Si le résultat ne correspond pas à vos attentes, inspectez le canevas et annulez l'opération concernée avant de demander une autre modification.

Pour les fenêtres collaborant sur le même projet, l'annulation suit les modifications initiées dans la fenêtre courante. Les modifications provenant d'une autre fenêtre n'entrent pas directement dans sa pile d'annulation ; le résultat de l'annulation se synchronise sur le canevas partagé. La sélection, le panoramique et le zoom restent locaux. Voir [Collaboration sur le canevas entre fenêtres](../studio-collaboration/).

## Raccourcis

Les raccourcis font partie de l'interaction avec le canevas Artis. Les valeurs par défaut courantes incluent :

| Action | macOS | Windows |
| --- | --- | --- |
| Annuler | Cmd+Z | Ctrl+Z |
| Rétablir | Cmd+Shift+Z | Ctrl+Shift+Z |
| Supprimer la sélection | Delete | Delete |
| Grouper / dissocier | Cmd+G / Cmd+Shift+G | Ctrl+G / Ctrl+Shift+G |
| Tout sélectionner | Cmd+A | Ctrl+A |
| Zoom avant / arrière | Cmd+= / Cmd+- | Ctrl+= / Ctrl+- |
| Réinitialiser le zoom | Cmd+0 | Ctrl+0 |
| Ajuster la fenêtre d'affichage | Cmd+Shift+0 | Ctrl+Shift+0 |
| Quitter l'état d'édition courant | Esc | Esc |

Agent Studio utilise `Cmd` sur macOS et `Ctrl` sur Windows. Les hôtes intégrés peuvent modifier ou désactiver les valeurs par défaut ; suivez les raccourcis affichés par le produit.

Dans Agent Studio, `V` sélectionne l'outil Sélection, `H` sélectionne l'outil Main, et `Esc` quitte l'état d'édition courant. Lorsqu'un champ de saisie a le focus, ses raccourcis d'édition de texte ont la priorité. Les hôtes intégrés affichent les raccourcis remappés dans l'interface.

## Garde-fous d'édition

Vérifiez la sélection avant de supprimer ou d'effectuer des modifications groupées. Agent Studio verrouille les contrôles d'édition dans la fenêtre courante pendant l'application des opérations de canevas ; attendez la fin et inspectez le résultat avant de continuer. Les hôtes intégrés définissent leur propre comportement de verrouillage.
