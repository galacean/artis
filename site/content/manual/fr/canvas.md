# Concepts et modes du canevas

Artis fournit aux produits créatifs un canevas interactif dans le navigateur. Il permet d'organiser les éléments et de prévisualiser les modifications ; les barres d'outils, panneaux de propriétés, options d'enregistrement et d'exportation dépendent du produit hôte. Identifiez d'abord les modes et les outils disponibles dans votre produit, puis consultez [Modifier et organiser une composition](../canvas-editing/).

## Canevas, zone de visualisation et éléments

- **Canevas** : espace dans lequel le contenu créatif est organisé et modifié.
- **Zone de visualisation** : partie du canevas actuellement visible et échelle d'affichage ; le zoom et le déplacement modifient la vue.
- **Éléments** : objets modifiables du canevas, comme du texte, des images, des vidéos, des animations ou des conteneurs. Les types et les propriétés disponibles dépendent du mode et du produit hôte.

## Éléments courants

- **Texte** : titres, descriptions et autres contenus textuels. Dans Agent Studio, sélectionnez un texte pour régler sa police, sa taille, sa graisse, son alignement, sa couleur et son contour ; les hôtes intégrés proposent les propriétés correspondant à leur intégration.
- **Images et vidéos** : dans Agent Studio, elles peuvent être importées et placées comme éléments indépendants du canevas ; les images peuvent être recadrées et les contenus pris en charge peuvent être téléchargés selon le format d'exportation. Les hôtes intégrés définissent leur propre périmètre d'importation, de modification et d'exportation.
- **Plans de travail, groupes et cartes** : ils organisent des éléments ou accueillent des livrables tels que des prototypes et des spécifications de conception. Certaines actions n'apparaissent que dans la barre d'outils ou le menu contextuel de sélections particulières.
- **Animations** : elles accueillent du contenu Galacean Effects, dont l'aperçu et l'exportation diffèrent de ceux des images statiques. Agent Studio permet de prévisualiser une animation et d'exporter une animation individuelle en JSON.

Après la sélection, la barre d'outils varie selon le type et le nombre d'éléments sélectionnés. Si une action n'apparaît pas, vérifiez que le canevas est prêt, que le type de sélection est pris en charge et qu'un Agent ne l'a pas temporairement verrouillé.

## Images GIF

Les ressources d'image Artis prennent en charge le décodage et la lecture des GIF sur le canevas, tout en restant des éléments d'image dans la composition. La lecture respecte les délais entre images et les informations de boucle ; les captures statiques et les exportations PNG, JPEG ou WebP ne conservent pas l'animation. Dans Studio, vous pouvez ajouter un fichier à la conversation ; la capacité de l'Agent à le lire ou à comprendre l'image dépend de son accès aux fichiers et de ses capacités de vision. Voir [Pièces jointes et références aux éléments du canevas](../studio-chat/).

## Artis et SceneArtis

- **Artis** repose sur des données d'éléments métier et convient à la création d'affiches, de tableaux blancs, de cartes et de compositions de ressources.
- **SceneArtis** traite les données de scène Galacean Effects et permet notamment d'utiliser plusieurs scènes, des vues à différentes dimensions et des aperçus d'animation.

Artis et SceneArtis sont deux modes de canevas distincts. Le produit intégré choisit le mode lors de l'intégration, et l'hôte décide des outils accessibles aux utilisateurs. Les fonctions de scène et d'animation de SceneArtis ne sont pas des commandes générales du mode Artis.

| Type de contenu | Mode correspondant | À vérifier |
| --- | --- | --- |
| Composition de texte, d'images et d'éléments métier | Artis | Éléments et propriétés de modification proposés par l'hôte |
| Scène Galacean Effects existante | SceneArtis | Disponibilité des commandes de scène, des vues à différentes dimensions et de lecture |

Ce tableau aide à comprendre les modes ; il ne signifie pas que l'utilisateur peut changer de mode d'exécution dans chaque produit hôte.

## Galacean Effects et Artis

Galacean Effects fournit les capacités sous-jacentes de rendu en temps réel et d'exécution des scènes. Artis y ajoute des fonctions d'édition d'éléments, de sélection, de gestion de la vue et d'historique adaptées aux outils créatifs. Les créateurs effectuent leurs modifications dans l'interface du produit hôte ; pour les données de scène et les modalités d'intégration, consultez la [référence développeur](../canvas-agent/) et la documentation de l'API.

![Couches du moteur du canevas](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/L0n1QZmxf9kAAAAAQCAAAAgADuimAQFr/original)

> Couches du moteur du canevas

## Utiliser le canevas dans Agent Studio

Le canevas d’Agent Studio se trouve à côté de la conversation avec l’agent dans l’espace de travail du projet. Une fois le canevas prêt :

1. Sélectionnez un élément avec l'outil de sélection de la barre d'outils de gauche ; passez à l'outil main pour déplacer la vue.
2. Créez un plan de travail ou du texte depuis la barre d'outils de gauche, ou ouvrez « Ajouter » pour importer une image, une vidéo ou une animation.
3. Sélectionnez un élément, puis utilisez la barre d'outils flottante ou le menu contextuel pour le modifier, le regrouper, changer son ordre, l'ajouter à la conversation ou l'exporter.
4. Utilisez les commandes du canevas pour annuler, rétablir, zoomer, ajuster la vue au canevas, centrer la sélection ou lancer la mise en page automatique.

Les actions disponibles dépendent de la sélection. Le canevas est temporairement verrouillé pendant l'application d'une proposition par l'Agent ; une fois l'opération terminée, vérifiez le résultat avant de poursuivre.

## À lire ensuite

- [Modifier et organiser une composition](../canvas-editing/)
- [Vue, historique et raccourcis](../canvas-viewport/)
- [Scènes et aperçu](../canvas-scenes/)
