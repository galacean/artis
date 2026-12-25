# Consultation créative et confirmation

Vous pouvez discuter de l'objectif et de la direction avant de fournir une invite complète. Agent Studio sépare la collecte des exigences de la génération. Ses workflows créatifs structurés actuels couvrent la conception d'interface utilisateur et les images.

## Commencez par l'objectif

Décrivez le problème, le public, l'emplacement, les références et le contenu à préserver. Par exemple :

```text
我想为创作工作坊做一张活动海报。
请先建议两种视觉方向，确认用途、比例和文案后再生成。
我已经确定活动名称，不要改写；其他细节可以给建议。
```

L'Agent peut expliquer ses recommandations avant d'afficher une carte de questions, ou passer directement à l'exécution lorsque les informations sont suffisantes. Précisez si vous souhaitez d'abord examiner le plan. La soumission d'une carte peut poursuivre la génération ; pour seulement discuter, vérifiez d'abord ses indications ou choisissez « Annuler la tâche ».

## Répondez aux cartes de questions

Les cartes peuvent contenir des champs texte, à choix unique, à choix multiple ou numériques. Complétez les champs obligatoires et inspectez les recommandations. Utilisez une réponse personnalisée lorsque cela est pris en charge ; une recommandation ne sélectionne pas une réponse à votre place.

Choisissez Confirmer pour soumettre les réponses ou Annuler la tâche pour mettre fin à la consultation. Les cartes soumises restent dans l'historique et ne peuvent pas modifier une version plus récente des exigences. Si une autre fenêtre a déjà traité la question, actualisez son état actuel au lieu de soumettre à plusieurs reprises une ancienne réponse.

![Carte de questions avec choix d’images, réponses libres et confirmation](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/SHVlSL3N1NEAAAAAQXAAAAgADuimAQFr/original)

> Carte de questions avec choix d’images, réponses libres et confirmation

Examinez tous les champs obligatoires, y compris l'objectif, le rapport d'aspect et le texte, avant de confirmer.

Avec exactement une interaction en attente et sans pièces jointes ni références d'éléments, vous pouvez également répondre dans le composeur. L'espace de travail achemine le texte vers cette consultation. Utilisez la carte pour plusieurs questions en attente, des choix précis ou des erreurs de validation.

## Confirmez le plan avant la génération

Avant de soumettre des réponses ou une demande de génération explicite, examinez le type de sortie, la quantité, les dimensions ou le rapport d'aspect, le contenu, le style et les références. Les interactions actuelles collectent et soumettent les réponses via des cartes de questions ; il n'existe pas de carte de confirmation finale distincte obligatoire. Pour la conception d'interface utilisateur, examinez également le prototype par rapport au visuel, l'appareil, le système de conception et la politique d'imagerie : les images générées et les espaces réservés conduisent à des résultats et à des appels de génération différents.

Pour modifier le plan, décrivez la nouvelle exigence et laissez l'agent la mettre à jour pour confirmation. Ne confirmez pas un plan modifié via une ancienne carte. L'annulation met fin à la tâche en cours ; elle ne supprime pas le travail existant et ne retire pas une demande déjà acceptée par un fournisseur.

![Génération d’image après envoi des exigences](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/5AHURY70OLkAAAAAQWAAAAgADuimAQFr/original)

> Génération d’image après envoi des exigences

Le raccourci Conception d'interface utilisateur envoie directement la sortie, l'appareil et le système sélectionnés avec le message, sans boîte de dialogue de confirmation de conception supplémentaire. L'extension du canevas est soumise via son action Appliquer. Examinez les paramètres avant ces actions explicites ; elles ne nécessitent pas de répéter un questionnaire de consultation.

## Distinguez trois opérations

| Opération | Ce qu'elle confirme | Ce qu'il faut vérifier ensuite |
| --- | --- | --- |
| Exigences créatives | La sortie et la portée à générer | L'état de génération et les artefacts |
| Proposition de canevas | Des modifications spécifiques aux éléments actuels | L'état d'exécution et les modifications du canevas |
| Ajouter ou changer d'artefact | Le résultat ou la version à utiliser sur le canevas | L'état de montage et la version |

Confirmer les exigences n'applique pas une proposition de canevas et n'insère pas un artefact. Les opérations de canevas validées sans exigence de confirmation supplémentaire peuvent s'exécuter automatiquement. Voir [Examiner et appliquer les suggestions](../agent-proposals/).

## Continuez après une interruption

Rouvrez le projet et la conversation d'origine, puis inspectez les questions en attente et l'état de la tâche. Les réponses soumises restent historiques ; utilisez la dernière carte en attente pour continuer. La reconnexion ne transforme pas une ancienne confirmation en autorisation pour un nouveau plan.

Après une erreur de soumission, vérifiez l'état avant de réessayer. Une demande peut avoir été acceptée alors que son résultat est encore en cours de synchronisation. Ne créez pas immédiatement une autre génération payante. Régénérer crée une nouvelle tâche d'image ; Continuer pour un brouillon d'interface utilisateur inachevé est un chemin de récupération distinct. Voir [Enregistrer, récupérer et exporter](../studio-delivery/).

## Continuez à itérer après la génération

Inspectez le résultat, puis ajoutez-le au canevas, réutilisez ses ressources ou demandez une révision ciblée. Pour un prototype, identifiez la version et les régions à préserver. Pour une image, distinguez la nouvelle génération, le remplacement de la source et les modifications de mise en page du canevas. Des cibles et des contraintes claires rendent les résultats plus faciles à examiner.

Continuez avec le [tutoriel](../studio-quickstart/), la [conception d'interface utilisateur](../studio-ui-design/) ou la [création de médias](../studio-media/).
