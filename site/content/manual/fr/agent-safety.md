# Modifications du canevas et confirmation

Une proposition est liée à la révision du canevas utilisée pour la créer. Lorsque cette révision change, la proposition devient obsolète et doit être recréée à partir du canevas le plus récent afin d'éviter d'écraser des modifications plus récentes.

## Propositions après des modifications du canevas

Si vous ou une autre opération modifiez le canevas après la création d'une proposition, inspectez le résultat actuel. Si l'interface indique que la proposition est obsolète ou que la révision du canevas ne correspond plus, ne réappliquez pas l'ancienne proposition. Demandez à l'agent de créer une nouvelle suggestion à partir du canevas actuel.

La révision du canevas protège les modifications plus récentes contre l'écrasement par une proposition plus ancienne. Lorsque vous voyez un statut de canevas modifié, confirmez quelles modifications sont déjà présentes, puis demandez à nouveau la modification restante. Ne contournez pas la vérification de révision et ne forcez pas l'exécution d'une ancienne proposition.

## Opérations à haut risque

La suppression retire les éléments ciblés, le remplacement écrase le contenu cible et les modifications en masse s'appliquent à plusieurs éléments. Vérifiez les cibles et l'impact de l'opération, puis suivez l'invite de confirmation de l'hôte. En cas de doute, rejetez la proposition ou réduisez son périmètre.

Pour les modifications difficiles à annuler, demandez des propositions plus petites et inspectez le canevas après chacune d'elles. Si une confirmation liste plusieurs cibles, vérifiez chaque cible avant de décider.

## Pendant le travail de l'agent

Agent Studio verrouille les contrôles d'édition dans la fenêtre actuelle pendant l'application des opérations sur le canevas. D'autres fenêtres collaborant peuvent toujours modifier le canevas du projet. La validation des propositions vérifie la version et le contenu partagés du canevas ; s'ils changent, synchronisez et inspectez le résultat avant de demander une nouvelle proposition. Attendez la fin de l'exécution avant de modifier à nouveau, et vérifiez les modifications partielles après un échec. Les hôtes intégrés définissent leur propre politique de verrouillage.

Agent Studio conserve les messages et l'activité pendant l'exécution d'une tâche. Il bloque le changement de projet ou de conversation pendant que l'agent attend le résultat d'une commande de canevas ou applique une proposition. Terminez ou arrêtez l'exécution, puis changez et inspectez le canevas.

## Les exigences et la confirmation du canevas ont des périmètres distincts

La confirmation des exigences couvre le plan de génération ; elle n'autorise pas des modifications arbitraires du canevas. Les opérations sur le canevas ont leur propre politique et leurs propres exigences de confirmation. Les artefacts générés peuvent encore nécessiter une insertion explicite ou un changement de version. Voir [Consultation créative et confirmation](../studio-creative/).

Le produit hôte définit les autorisations et les niveaux de risque ; le texte d'un agent ne peut pas remplacer la confirmation du produit. Pour l'intégration développeur, voir [Intégration de Canvas Bridge](../canvas-agent/).
