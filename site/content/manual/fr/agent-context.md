# Contexte du canevas et conversation

L'agent utilise le contexte du projet, de la conversation et du canevas fourni par l'hôte pour produire des réponses ou des propositions. Énoncez clairement votre objectif et joignez les fichiers ou références d'éléments de canevas pertinents pour cibler la tâche.

## Décrivez votre objectif

Expliquez ce que vous souhaitez modifier, le résultat attendu et ce qui doit rester inchangé. Décomposez les objectifs importants en étapes plus petites que vous pouvez vérifier.

Facilitez la révision d'une demande en énonçant quatre points :

1. **Objectif** : ce que vous souhaitez accomplir.
2. **Cible** : l'élément de canevas ou la zone à modifier.
3. **Contraintes** : le texte, les images, la position ou le style qui doivent rester tels quels.
4. **Résultat attendu** : la modification de mise en page, de style ou d'actif que vous souhaitez voir.

```text
目标：
对象：
约束：
期望结果：
```

Par exemple : « Déplacez le titre au-dessus de l'image principale et augmentez sa taille. Laissez l'image et l'arrière-plan inchangés. » Cette demande est plus facile à évaluer que « rendez-le plus beau ».

## Fournissez le contexte

Agent Studio prend en charge les pièces jointes d'images et les références aux éléments actuels du canevas. Les hôtes intégrés exposent les entrées de contexte configurées pour leur intégration. N'incluez que les éléments pertinents ; une référence d'élément identifie un objet mais n'accorde aucune permission d'opération supplémentaire.

Dans Agent Studio, sélectionnez un élément de canevas et utilisez l'action d'ajout à la conversation pour placer une référence près du composeur. Vous pouvez également utiliser le contrôle de pièce jointe, le glisser-déposer ou le collage pour ajouter des fichiers image pris en charge. Supprimez les références ou pièces jointes non pertinentes avant l'envoi.

Une référence d'élément identifie ce dont vous parlez ; elle n'accorde pas la permission de le modifier. Les pièces jointes fournissent du matériel extérieur au canevas actuel. N'incluez que les fichiers pertinents et vérifiez les puces de référence avant l'envoi.

Si des objets se déplacent ou permutent dans une zone annotée, vérifiez la sélection avant l’envoi. L’aperçu reste lié au message et ne figure pas dans les fichiers du projet.

## Indiquer les retouches sur le canevas

Choisissez **Annoter** à gauche. Cliquez pour placer un repère ou faites glisser le pointeur pour tracer un rectangle. Décrivez le changement et appuyez sur Entrée pour ajouter la note à la conversation. Par exemple, indiquez « Balade à vélo au bord du lac » sur le titre et « Fond orange » sur le bouton. Ajoutez « Conserver la date et le lieu » et envoyez les deux notes ensemble.

Sélectionnez un numéro ou une note au-dessus du champ de saisie pour la modifier ou la déplacer. Vous pouvez aussi la supprimer à cet endroit. Après un changement d’outil, choisissez **Reprendre la note**. Échap annule la saisie et une seconde pression ferme l’outil. Les brouillons restent associés à la conversation dans l’onglet actif, même si l’envoi échoue. Si vous rechargez la page avant confirmation, Artis vérifie la tâche initiale avant tout nouvel envoi pour éviter les doublons. Sélectionnez à nouveau les pièces jointes. Un message accepte 12 notes au maximum. L’aperçu numéroté compte pour une pièce jointe. Les repères sont exclus de l’export du canevas.

Artis capture la vue au moment du marquage. Si vous faites défiler la page entre le titre et le bouton, les deux vues figurent séparément dans la même image numérotée. Précisez le nom du contrôle ou le texte initial. Si la vue change après rechargement, retrouvez la position initiale ou déplacez la note. Artis vous prévient si seul un schéma de position est disponible. L’historique conserve les notes et l’image.

Sur une page UI Design publiée, sélectionnez un titre ou un bouton pour essayer la couleur, la taille, le gras et l’alignement du texte. Maintenez **Voir l’original** pour comparer. Ajouter la note rétablit la page et transmet à l’agent les valeurs initiales et proposées. Pour les diapositives, **Annoter** à côté des commandes de navigation joint le numéro de page et le chemin du fichier.

## Une conversation n'est pas une modification du canevas

Un agent peut répondre à des questions, discuter d'une approche ou proposer des opérations. Une réponse ordinaire ne modifie pas le canevas. Les propositions validées s'exécutent automatiquement ou attendent une confirmation selon la politique de l'hôte. Agent Studio exécute automatiquement les propositions valides qui ne nécessitent aucune confirmation.

![Prototype d’inscription sélectionné et commande Ajouter au chat](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/HDVKQ7sNHYAAAAAAQTAAAAgADuimAQFr/original)

> Prototype d’inscription sélectionné et commande Ajouter au chat

![Référence du canevas et suppression encadrées en rouge](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/TefzQpmeLEwAAAAAQFAAAAgADuimAQFr/original)

> Référence du canevas et suppression encadrées en rouge

Dans cet exemple anglais, le prototype d’inscription est sélectionné. La même action peut référencer un texte ou une image sélectionnés.

Surveillez l'état d'exécution après l'envoi. Vous pouvez arrêter une exécution active. Si un message ne peut pas être envoyé, vérifiez la connexion au service local et si le mode d'exécution sélectionné est disponible. Les réponses terminées restent dans l'historique de la conversation. Le changement de conversation efface les références de canevas actuelles afin qu'elles ne soient pas transférées accidentellement vers une autre tâche.

Appuyez sur Entrée pour envoyer et sur Maj+Entrée pour insérer un saut de ligne. Pendant l'exécution, le champ de saisie est désactivé et un bouton d'arrêt apparaît. Après l'arrêt, examinez la dernière réponse et le canevas avant de soumettre à nouveau pour éviter les doublons.

L'intégration hôte définit le contexte et les outils que l'agent peut utiliser. Les entrées d'Agent Studio sont décrites ici ; les hôtes intégrés suivent les entrées affichées dans leur propre interface. Ensuite, consultez [Examiner et appliquer les suggestions](../agent-proposals/) pour le flux de travail des propositions.
