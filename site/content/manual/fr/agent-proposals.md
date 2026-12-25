# Examiner et appliquer les suggestions

Une proposition contient une ou plusieurs opérations de canevas. Agent Studio exécute automatiquement les propositions valides qui ne nécessitent aucune confirmation. Les opérations nécessitant une confirmation attendent que vous les appliquiez ou les rejetiez. Les hôtes intégrés peuvent appliquer une autre politique.

## Examiner une suggestion

Vérifiez les cibles, les modifications attendues et la portée. La ligne d'état de la proposition de Studio affiche l'état de validation/d'exécution et l'intention ; les confirmations en attente affichent également le risque et les actions. Les hôtes intégrés présentent leurs propres détails. La validation ne garantit pas le succès de l'exécution : vérifiez l'état final et le canevas.

Les propositions nécessitant une confirmation affichent une carte « Appliquer / Rejeter » pour laisser la décision à l'utilisateur.

## Comprendre l'état d'une proposition

| État de l'interface | Signification | Que faire |
| --- | --- | --- |
| Validation en cours | Le produit vérifie les opérations et les cibles | Attendez la validation ; ne soumettez pas à nouveau |
| Applicable / confirmation requise | La validation a réussi ; une exécution automatique ou une décision de l'utilisateur suit | Attendez, ou examinez les cibles, la portée et le risque avant de confirmer |
| Application en cours | L'opération a été soumise au canevas | Attendez la fin et évitez de modifier simultanément |
| Appliquée | Le canevas signale que l'opération est terminée | Inspectez le résultat avant de continuer |
| Le canevas a changé | La proposition repose sur un état obsolète | Examinez le canevas actuel et demandez une nouvelle proposition |
| Non pris en charge | L'hôte ou la sélection actuelle ne peut pas effectuer cette opération | Changez la cible ou utilisez une action manuelle du produit |
| Échec | L'exécution ou la synchronisation du résultat a échoué | Vérifiez l'erreur et le canevas actuel avant de réessayer |

## Appliquer ou rejeter

Pour une confirmation en attente, choisissez « Appliquer » si la proposition correspond à votre intention, ou « Rejeter » et décrivez la modification nécessaire. Attendez l'état « Appliquée » et inspectez le canevas. Confirmer des exigences créatives ou prévisualiser un artefact d'interface utilisateur est une étape distincte et n'applique pas cette proposition.

« Rejeter » n'apparaît que pour une confirmation explicite. Les opérations valides sans cette exigence s'exécutent automatiquement ; attendre un bouton n'empêchera pas l'exécution. Pour en discuter d'abord, demandez des suggestions sans modification. Après l'exécution, inspectez le résultat et utilisez l'annulation de canevas prise en charge ou demandez une révision.

## Si une opération échoue

Si une proposition échoue ou si seules certaines modifications sont effectuées, lisez d'abord l'erreur et l'état de l'interface. Vérifiez le canevas actuel avant de décider s'il faut réessayer, fractionner la tâche ou demander une nouvelle suggestion. Évitez de répéter une opération tant que son état n'est pas clair.

« Réessayer l'envoi » et « Réessayer la synchronisation » rétablissent la transmission et l'enregistrement des résultats ; ils ne relancent pas la génération. La modification du canevas peut déjà exister alors que la transmission est en attente. Inspectez l'état et utilisez la commande de reprise plutôt que de renvoyer la modification pour remplacer un résultat manquant.

Pour les modifications de canevas qui surviennent après la création d'une proposition, consultez [Modifications du canevas et confirmation](../agent-safety/).
