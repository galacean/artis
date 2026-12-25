# Modifier et organiser une composition

L'intégration hôte définit les éléments de canevas et les outils disponibles. Les étapes ci-dessous décrivent Agent Studio ; les autres hôtes intégrés utilisent leurs contrôles exposés pour le même flux de sélection, de modification et de révision.

## Sélectionner et transformer

Cliquez sur un élément pour le sélectionner, puis faites-le glisser pour le déplacer. Dans Agent Studio, des poignées de mise à l'échelle et de rotation apparaissent pour les types d'éléments et les états d'outil pris en charge. La sélection multiple permet de transformer ensemble les éléments sélectionnés. Vérifiez les limites de la sélection avant de faire glisser afin que les éléments voisins ne soient pas inclus involontairement.

Dans Agent Studio, la sélection d'un texte, d'une image ou d'un cadre affiche des contrôles flottants spécifiques au type. Les champs numériques sont validés à la confirmation ou à la perte de focus. Utilisez le panneau de propriétés pour apporter des modifications précises à la position, à la taille ou au contenu, puis vérifiez le canevas.

## Interagir avec une carte HTML

Double-cliquez sur une carte HTML interactive pour utiliser ses boutons, champs et liens ; cliquez sur une zone vide du canevas ou sur « Quitter l'interaction » pour revenir au canevas. Pour modifier le contenu de la page, sélectionnez la création et ouvrez « Modifier les fichiers de la création » dans la barre d'outils flottante, ou demandez à l'Agent de la modifier.

## Ajouter et organiser des éléments

Dans Agent Studio, utilisez la barre d'outils de gauche pour créer un texte ou un cadre, ou ouvrez **Ajouter** pour téléverser une image, une vidéo ou un effet. Les images et vidéos locales peuvent également être glissées sur le canevas. Les imports sont placés près du point de dépôt et sélectionnés ; plusieurs fichiers sont décalés pour éviter un chevauchement exact. Attendez le chargement des ressources avant de poursuivre la modification.

Lorsqu'une ressource ne se charge pas, Agent Studio affiche un état d'erreur sur l'élément du canevas. Vérifiez le format, le fichier et l'accès réseau, puis réessayez ou importez-le à nouveau comme indiqué.

## Contrôles spécifiques aux éléments

- **Texte** : définissez la police, la taille, la graisse, l'alignement, la couleur et le contour. Attendez le chargement d'une police nouvellement sélectionnée avant de vérifier la mise en page finale.
- **Cadres** : Agent Studio permet de basculer entre la mise en page automatique et libre. La largeur et la hauteur peuvent être modifiées en mise en page libre ; les dimensions invalides sont rétablies à leurs valeurs précédentes.
- **Images** : sélectionnez une image et utilisez l'outil de recadrage pour ajuster ses limites avant d'appliquer. L'extension d'image nécessite un modèle média prenant en charge l'extension ; configurez-le dans les paramètres média avant d'utiliser le contrôle.
- **Conteneurs et groupes** : Agent Studio affiche les calques enfants d'un cadre, d'un groupe ou d'un conteneur d'effets. Réduisez les nœuds de l'arborescence, activez ou désactivez la visibilité, ou sélectionnez un enfant. Les éléments enfants générés à l'exécution ne peuvent pas être sélectionnés directement.

Si le contrôle attendu est absent, vérifiez que l'élément sélectionné prend en charge l'action et que le service ou le modèle requis est disponible.

## Copier et coller

Dans Agent Studio, le copier-coller fonctionne lorsque le canevas a le focus ; les mêmes actions sont également disponibles depuis son menu contextuel. Pendant la modification d'un champ de texte, les raccourcis clavier s'appliquent au texte plutôt qu'au canevas. Le collage de fichiers externes ne prend en charge que les types de ressources reconnus par le produit.

## Organiser la mise en page et l'ordre

L'alignement et la distribution facilitent la disposition cohérente de plusieurs éléments ; l'ordre détermine quels éléments apparaissent au premier plan. La barre d'outils de sélection multiple d'Agent Studio propose le groupement, l'alignement, la distribution et la mise en page intelligente ; les cadres, groupes et conteneurs d'effets disposent d'un panneau de hiérarchie des éléments enfants. Vérifiez la sélection avant de supprimer, grouper ou modifier plusieurs éléments.

Dans Agent Studio, cliquez avec le bouton droit sur la sélection pour accéder à la copie, au collage, au groupement, à la dissociation, à l'ordre, au centrage de la sélection et à l'exportation. Pour une sélection multiple, la barre d'outils flottante propose le groupement, l'alignement, la distribution et la mise en page intelligente ; les commandes incompatibles avec la sélection sont désactivées ou masquées.

## Suite

Consultez [Vue, historique et raccourcis](../canvas-viewport/) pour le zoom, l'annulation et le rétablissement, ou [Scènes et aperçu](../canvas-scenes/) pour les limites de SceneArtis.

## Modification directe alternative et tâches de l'agent

Dans Studio, utilisez une image comme visuel principal et ajoutez des textes, des cadres ou d'autres éléments séparés. Le contenu bitmap ne devient pas automatiquement un objet modifiable. Sélectionnez et référencez une cible, indiquez les modifications et contraintes, puis poursuivez la modification directe après l'exécution.

![Affiche générée sur le canevas anglais](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/cWnDTaEKoTAAAAAAQWAAAAgADuimAQFr/original)

> Affiche générée sur le canevas anglais

Un cadre distinct identifie un texte modifiable séparément. Sélectionner une image et ouvrir Recadrer affiche grille, dimensions et action de recadrage. Vérifiez la zone conservée avant application.

![Grille, dimensions et commande de recadrage d’image](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/FGBPRZqp0_8AAAAAQOAAAAgADuimAQFr/original)

> Grille, dimensions et commande de recadrage d’image

Les modifications de mise en page et la génération de ressources sont des opérations distinctes. Le recadrage ne régénère pas ; l'extension nécessite des capacités média. Consultez le [tutoriel](../studio-quickstart/) et la [réutilisation des médias](../studio-media/).
