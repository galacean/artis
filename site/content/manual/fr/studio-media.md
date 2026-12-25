# Génération et réutilisation de médias

Agent Studio utilise des fournisseurs et modèles de médias configurés indépendamment pour les images, la vidéo et l'audio. Les actions disponibles dépendent du service et du modèle ; les modèles de chat et de médias ne se remplacent pas mutuellement.

## Décrire la tâche à l'agent général

Activez Media Generation dans Paramètres → Plugins, puis configurez le fournisseur multimédia et le modèle. Décrivez l’usage, le style, les dimensions, les images de référence ou la durée dans la conversation normale. Désactiver le plugin masque la génération autonome et la régénération ; les ressources enregistrées restent accessibles. UI Design peut toujours appeler les modèles d’image et entraîner des frais.

Pour les images, discutez de l'orientation et utilisez la [consultation et confirmation](../studio-creative/) avant de générer. La consultation structurée actuelle couvre les images et l'UI ; la vidéo et l'audio n'offrent pas nécessairement le même workflow de carte de confirmation.

Si une action est indisponible ou rejetée, vérifiez le fournisseur, le type de sortie et le modèle dans les paramètres de médias. La prise en charge des images de référence, des masques et de l'extension varie ; la génération d'images seule n'implique pas toutes les capacités d'édition.

## Prévisualiser et régénérer

Les cartes d'actifs terminés affichent le type, le nom, la taille et le résultat. Inspectez ou lisez le contenu avant de le réutiliser. La vidéo et l'audio disposent de contrôles de lecture. L'absence d'informations sur le fournisseur ne signifie pas une consommation nulle ni une exécution réussie.

Régénérer crée une nouvelle tâche et peut consommer davantage de quota de service. Cela ne remplace pas les actifs déjà utilisés sur le canvas. Utilisez une action de remplacement de source prise en charge ou ajoutez le nouvel actif et ajustez la composition.

![Carte du résultat d’image générée et actions suivantes](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/sXeGS528tVMAAAAAQZAAAAgADuimAQFr/original)

> Carte du résultat d’image générée et actions suivantes

## Ajouter des actifs au canvas

Faites glisser les résultats d'image/vidéo sur le canvas, ou importez des fichiers locaux pris en charge depuis les contrôles d'ajout. La position de dépôt place le nouvel élément ; plusieurs fichiers sont décalés à proximité. Inspectez la sélection et le contenu résultants.

L'audio peut être lu et consulté comme actif de projet, mais ne peut pas être déposé comme les images/vidéos. Distinguez l'ajout d'un élément du remplacement de sa source. Une pièce jointe de chat est un contexte, pas une insertion automatique dans le canvas.

## Recadrer et étendre

Sélectionnez une image, ouvrez Recadrer, ajustez la région et appliquez. Le recadrage modifie sa région d'affichage sur le canvas plutôt que de générer une autre image.

L'extension nécessite un modèle d'image compatible. Sélectionnez l'image, ajustez la région cible et vérifiez la taille et le modèle avant de choisir **Marge d'extension**. Suivez sa progression et inspectez l'image importée. Après l'arrêt, inspectez l'état de la tâche et de l'image. **Réessayer l'importation** restaure l'insertion d'un résultat généré existant.

![Grille, dimensions et commande de recadrage d’image](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/FGBPRZqp0_8AAAAAQOAAAAgADuimAQFr/original)

> Grille, dimensions et commande de recadrage d’image

L'éditeur de recadrage expose la largeur, la hauteur, le rapport d'aspect et un rectangle visible. Vérifiez la zone conservée avant d'appuyer sur **Recadrer**.

![Limites d’extension d’image pendant la génération](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/XdjmTYuUpqsAAAAAQPAAAAgADuimAQFr/original)

> Limites d’extension d’image pendant la génération

L'état de progression affiche **Arrêter** et une barre de progression. Vérifiez l'image importée une fois la génération terminée.

La génération est un travail externe. L'annulation sur le canvas affecte l'historique d'édition pris en charge et ne retire pas les requêtes acceptées ni la facturation. Les dimensions, le rapport d'aspect et le format renvoyés déterminent la sortie réelle.

## Animation et pièces jointes de chat

Les images du canvas peuvent lire des GIF, tandis que les captures d'écran statiques et les exports d'images ne conservent pas l'animation. L'export vidéo vers GIF est une fonctionnalité distincte.

Vous pouvez joindre jusqu’à 8 fichiers par message. Pour les références visuelles, vérifiez que l’agent prend en charge le format et les entrées d’image. Pour parler d’une animation, vous pouvez fournir des images clés fixes. Consultez les [pièces jointes](../studio-chat/).

## Lorsqu'un résultat est indisponible

Vérifiez par étape : le service/le modèle avant la génération ; l'erreur et l'état d'acceptation après l'échec d'une tâche ; le type d'actif, l'accessibilité et les verrous du canvas pour les dépôts échoués ; et si la génération a déjà réussi avant de réessayer l'importation. Évitez les requêtes payantes en double tant que la configuration ou l'état de la tâche n'est pas clair. Consultez la [FAQ](../faq/) et la [livraison](../studio-delivery/).

[Extensions, diapositives et Skills](../studio-plugins/)
