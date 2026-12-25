# Glossaire

- **Artis** : Un environnement d'exécution d'édition sur canvas basé sur navigateur.
- **SceneArtis** : Un mode d'Artis qui utilise les scènes Galacean Effects comme source de données et peut prendre en charge les workflows de scène et de viewport.
- **Galacean Effects** : Le framework sous-jacent qui fournit à Artis des capacités de rendu en temps réel et d'exécution de scènes.
- **Produit hôte** : Une application créative qui intègre Artis et fournit sa propre interface, son périmètre fonctionnel et son comportement de persistance des données.
- **Agent Studio** : L'espace de travail créatif natif IA situé dans le répertoire `apps` du dépôt, combinant un canvas, des conversations d'agent, la conception d'interface et la génération de médias.
- **Canvas Bridge** : L'interface contrôlée du SDK Agent qui connecte un agent à un canvas Artis. Voir [Collaboration entre Artis et Agent](../agent-collaboration/) pour les workflows utilisateur et [Documentation développeur](../developer-overview/) pour l'intégration.
- **Proposition** : Un ensemble d'opérations sur le canvas demandées par un agent. Le fait de passer la validation ne signifie pas qu'elle a été appliquée ; l'exécution suit la politique du produit, avec confirmation de l'utilisateur lorsque nécessaire.
- **Révision du canvas** : Identifie l'état du canvas sur lequel une proposition était basée. Lorsque la révision change, la proposition devient obsolète et doit être recréée à partir du dernier état.
- **Artefact d'interface** : Un prototype, un visuel ou un design system généré par un workflow d'interface. La génération, l'aperçu et l'ajout au canvas sont des étapes distinctes.

Les hôtes intégrés peuvent personnaliser les noms des fonctionnalités et les capacités exposées. Ce glossaire utilise la terminologie d'Artis et d'Agent Studio ; suivez les libellés affichés dans votre produit hôte.

- **Canvas partagé** : Les éléments de projet et les modifications synchronisés entre les fenêtres d'Agent Studio ; la sélection et le viewport restent locaux à chaque fenêtre. Voir [Collaboration sur le canvas entre fenêtres](../studio-collaboration/).

- **CreativeBrief** : Objectifs, contraintes et provenance structurés pour une tâche créative ; voir [architecture](../developer-ai-native-architecture/).
- **Carte d'interaction** : Une interface de collecte d'exigences ou de confirmation ; l'historique soumis et les interactions en attente actuelle ont des états différents.
- **Reçu** : Un résultat d'exécution avec statut, éléments affectés et instantané ; une déclaration de modèle ne peut pas le remplacer.
- **Révision montée** : La version de l'artefact d'interface réellement utilisée sur le canvas, qui peut différer d'une version historique prévisualisée.
