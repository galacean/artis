# Scènes et aperçu

L'aperçu des scènes et des animations fait partie des fonctionnalités de SceneArtis, et non des outils généraux du mode élément métier d'Artis. Utilisez le workflow ci-dessous lorsque l'hôte intègre SceneArtis et expose ses contrôles de scène.

## Artis et SceneArtis

Le mode Artis standard est centré sur les éléments métier pour l'édition directe de la composition. SceneArtis fonctionne avec les scènes Galacean Effects et peut prendre en charge des workflows tels que le changement de scène, l'affichage de plusieurs tailles de viewport et l'aperçu d'animation.

## À vérifier avant de commencer

- Le produit actuel utilise-t-il le mode SceneArtis ?
- Fournit-il des contrôles pour changer de scène ou de taille de viewport ?
- Des contrôles de lecture, de pause ou d'aperçu sont-ils disponibles ?
- Pouvez-vous continuer à éditer pendant que l'aperçu est actif ?

## Examiner l'aperçu

Après être entré en aperçu, confirmez la scène active, la taille du viewport et l'état de lecture. Vérifiez que l'animation se termine, que les éléments ne sont pas rognés et que les mises en page restent correctes sur les différentes variantes de viewport. Si le contenu ne change pas après le changement de scène, attendez la fin du changement et inspectez à nouveau la vue.

Si ces contrôles sont absents, l'hôte n'a pas intégré ni exposé les contrôles SceneArtis ; cela n'indique pas une défaillance du canevas. Les formats de fichier de scène et l'intégration relèvent de la documentation développeur ; consultez les guides d'API et d'intégration.

## Si votre produit fournit ces contrôles

1. Choisissez une scène dans la liste de scènes de l'hôte.
2. Sélectionnez la taille de canevas ou la vue que vous souhaitez inspecter.
3. Utilisez les contrôles de lecture pour examiner l'animation et observer les modifications des éléments ou de la timeline.
4. Arrêtez l'aperçu avant d'éditer. Si l'édition est désactivée pendant la lecture, revenez au mode édition comme indiqué.

Enregistrez les modifications en cours avant de changer de scène ou de taille. Le produit hôte définit la persistance de l'état de scène et le comportement de changement.
