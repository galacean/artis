# Espace de travail, services et projets

Les projets sont enregistrés dans le service connecté. Un service local garde les fichiers sur votre ordinateur ; un service distant les garde chez son opérateur. Changer de service change les projets et agents visibles. Des projets de même nom sur des services différents sont indépendants.

## Connecter l’agent local à la page en ligne

[Artis Connect](../artis-connect/) relie Studio en ligne à votre agent local. Gardez le terminal ouvert et réutilisez le même répertoire de données pour reconnecter.

## Réutiliser les fichiers dans une nouvelle conversation

Dans le même projet, demandez « Utilise le logo d’hier dans l’en-tête de la page ». Les agents dotés d’outils de projet trouvent les ressources et œuvres enregistrées par leur nom. Pour plusieurs versions, précisez le fichier d’origine ou référencez sa carte.

Deux fenêtres de la même conversation partagent un espace de travail. Des conversations distinctes gardent leurs propres brouillons et partagent les œuvres enregistrées. Les espaces inactifs peuvent s’arrêter puis redémarrer au prochain accès aux fichiers. Les environnements distants peuvent expirer : vérifiez l’enregistrement.

## Configuration des services et des modèles

| Objectif | Condition |
| --- | --- |
| Discuter ou modifier le canevas | Agent connecté à son compte ou fournisseur API configuré |
| [Créer ou modifier des fichiers Web](../studio-file-works/) | Agent ayant accès aux fichiers, comme Codex local. API Providers ne lit ni ne modifie directement les fichiers du projet |
| Générer images, vidéo ou audio | Service multimédia distinct et ID de modèle pour ce type de sortie |

Si la liste est vide, vérifiez la clé API, la Base URL et les droits du compte, ou saisissez un ID de modèle. Gardez les clés dans les paramètres. Si l’agent local manque, vérifiez son fonctionnement dans le terminal avec le compte connecté puis relancez la détection. Consultez la [FAQ](../faq/).

## Importer les fichiers du projet

Importez jusqu’à 8 fichiers à la fois, chacun de 100 MiB au maximum. L’import sur le canevas crée des cartes ; les référencer dans le chat les transmet avec le message. Réessayez uniquement les imports incomplets. Supprimer une carte n’efface pas immédiatement le fichier du projet.

PDF, tableaux, Markdown, texte, modèles et HTML autonome utilisent les lecteurs compatibles ; les autres formats restent téléchargeables. L’import n’extrait pas les ZIP et ne collecte pas les fichiers voisins. Livrez les pages multifichiers comme [œuvres en fichiers](../studio-file-works/).

### Voir un modèle 3D

Double-cliquez sur une carte GLB/glTF ; glissez pour tourner et utilisez la molette pour zoomer. Avec les mouvements réduits, les animations démarrent en pause. Fournissez textures et tampons référencés par le glTF. Même sans dépendances ou aperçu, l’original reste téléchargeable.

### Choisir un lecteur par format

Dans Paramètres → Ouvrir avec, régler `.md` sur texte brut affiche le code des cartes Markdown qui suivent le choix par défaut. Les extensions d’une même ligne, comme `.htm` et `.html`, partagent le réglage. Tout réinitialiser affecte aussi les formats hors des résultats de recherche.

Ces préférences se synchronisent entre onglets de même origine dans ce navigateur. Elles ne changent ni les fichiers originaux, ni les réglages des collaborateurs, ni les images natives du canevas.

### Installer un lecteur et changer une seule carte

Choisissez un fichier ou une URL dans Paramètres → Plugins → Installer un plugin. Activez-le pour utiliser le lecteur dans les navigateurs connectés à ce service.

Choisissez Markdown Outline pour une des deux cartes Markdown et gardez le texte complet sur l’autre. Suivre le choix par défaut annule la sélection individuelle. Désactiver garde les choix ; désinstaller les efface.

## Langue d'affichage, thème et notifications

Le navigateur conserve ces préférences. Les changements de langue se synchronisent entre onglets de même origine et préservent brouillons, tâches actives et texte existant. Les nouvelles tâches utilisent la langue d’affichage sauf indication contraire pour la conversation ou le résultat. L’arabe change la direction de l’interface sans changer les coordonnées du canevas.

Les notifications de bureau exigent l’autorisation du navigateur. Paramètres → Général affiche aussi le répertoire local des projets.

## Créer et gérer des projets

Envoyer une demande depuis l’accueil crée un projet. Si un import échoue, vérifiez l’existence du projet avant de réessayer. Les conversations d’un projet partagent canevas et ressources. Créez un projet pour un canevas vide. Vérifiez son nom avant suppression.

## Créer des Skills pour l’espace de travail

Demandez à l’agent de transformer des règles de compte rendu ou de rédaction de marque en Skill installable. Une fois activé, il s’applique à tous les utilisateurs du service. Pour un essai dans un seul projet, donnez les règles dans la conversation actuelle. Consultez [Plugins, diapositives et Skills](../studio-plugins/).

## Éditer dans plusieurs fenêtres

Les fenêtres d’un même projet partagent le contenu du canevas et gardent leurs propres sélection, vue et historique d’annulation. Voir [collaboration entre fenêtres](../studio-collaboration/).

Pour exécuter les sources ou déployer Studio, consultez le [guide de développement](https://github.com/galacean/artis/blob/HEAD/docs/developing.md).
