# Collaboration sur le canevas entre fenêtres

Les fenêtres qui ouvrent le même projet sur un même service partagent le contenu du canevas. Vous pouvez afficher la vue d'ensemble dans une fenêtre et agrandir le titre pour le modifier dans une autre. Les modifications du texte sont synchronisées dans les deux fenêtres, tandis que le zoom, le déplacement de la vue et la sélection restent indépendants.

![Deux fenêtres du même projet avec zoom indépendant](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/mivyTKkMSB4AAAAAQWAAAAgADuimAQFr/original)

> Deux fenêtres du même projet avec zoom indépendant

Le nombre en ligne correspond aux fenêtres de canevas connectées au projet. Une personne ouvrant deux fenêtres compte donc pour deux connexions.

## Modifications et annulation

Les modifications manuelles fusionnent via un document partagé, sans choisir un canevas entier à écraser par un autre. Les modifications portant sur des propriétés différentes peuvent fusionner ; lorsque la même propriété est modifiée simultanément, inspectez le résultat synchronisé.

L'annulation et le rétablissement suivent les modifications initiées dans la fenêtre courante. Ils n'annulent pas directement les modifications d'une autre fenêtre. Les modifications résultant d'une annulation se synchronisent également vers les autres fenêtres. Les tâches de génération sont distinctes de l'historique du canevas, et la réouverture d'une fenêtre ne restaure pas sa pile d'annulation précédente.

## Propositions de l'agent et modifications simultanées

Avant d'envoyer une tâche de canevas, l'espace de travail attend la synchronisation des modifications en attente et fournit le canevas de projet enregistré comme contexte. La validation des propositions vérifie également la version et le contenu du canevas partagé afin de protéger les modifications plus récentes.

La fenêtre courante verrouille temporairement l'édition pendant l'application d'une proposition ; une autre fenêtre peut néanmoins modifier le canevas partagé. Si l'état change avant la soumission, l'espace de travail synchronise à nouveau le canevas courant. Inspectez le résultat et demandez à l'agent de régénérer sa proposition à partir du dernier état. Voir [Modifications du canevas et confirmation](../agent-safety/).

## Interruptions de connexion

Lorsque l'en-tête indique que la collaboration se reconnecte, des modifications locales peuvent encore être en attente de synchronisation. Gardez la fenêtre ouverte, vérifiez le service local et le réseau, et attendez le rétablissement de la connexion. Les modifications en attente sont envoyées lors de la resynchronisation ; confirmez l'état d'enregistrement avant de fermer la fenêtre.

Si la synchronisation échoue, inspectez l'erreur de l'indicateur d'état et utilisez la commande de nouvelle tentative disponible. Une composition visible localement ne prouve pas qu'elle a été persistée. L'actualisation d'une page peut entraîner la perte des modifications non synchronisées.

Lisez ensuite [Enregistrer, récupérer et exporter](../studio-delivery/) et [Vue, historique et raccourcis](../canvas-viewport/).
