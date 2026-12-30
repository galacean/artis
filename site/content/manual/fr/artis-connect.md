# Connecter votre agent local avec Artis Connect

Après association, Studio peut accéder aux projets locaux et lancer des tâches. Associez uniquement des sites fiables. Les projets et fichiers restent sur votre ordinateur ; l’agent peut transmettre les instructions et fichiers utiles au service de modèles et consommer le quota de votre compte.

## Première connexion

1. Exécutez `node -v` et vérifiez la version 24 ou supérieure. Avec nvm, vous pouvez lancer `nvm use 24`. L’agent doit être connecté à son compte et utilisable dans ce même terminal.
2. Ouvrez Artis App et copiez la commande. Pour la version stable de npm, le site officiel utilise `npx @galacean/artis-connect`. Conservez les éventuels suffixes `@beta` ou `@alpha` et l’argument `--app-url` complet, guillemets compris.
3. Choisissez le répertoire selon le tableau. Gardez le terminal ouvert, vérifiez le site dans le nouvel onglet et autorisez l’accès au réseau local lorsque le navigateur le demande.

| Début de commande | Où l’exécuter |
| --- | --- |
| `pnpm app:connect` | À la racine du dépôt Artis. Nécessite pnpm 10+. Exécutez d’abord `pnpm install --frozen-lockfile`. Les éléments manquants sont compilés automatiquement ; aucun lien global n’est nécessaire. |
| `npx` | Exécutez la commande depuis le dossier de votre choix, sans cloner le dépôt ni installer Artis globalement. Vérifiez le nom du paquet avant de confirmer le téléchargement proposé par npm. |

Si le projet utilise une ancienne version, choisissez un dossier vide ou lancez la version stable avec `npx @galacean/artis-connect@latest`. Conservez `--app-url` pour un site auto-hébergé.

### Se connecter sans npx · `npx: command not found`

Si `node -v` indique la version 24 ou une version ultérieure et que `npm -v` affiche une version, remplacez uniquement le `npx` initial de la commande copiée par `npm exec --`. Pour la version stable officielle, utilisez la commande suivante.

```sh
npm exec -- @galacean/artis-connect
```

Conservez les deux tirets `--` pour que npm transmette les arguments à Connect. Pour une préversion ou un site auto-hébergé, gardez le canal, `--app-url` et l’adresse complète avec les guillemets.

Si Node.js est trop ancien ou si npm manque, [installez Node.js 24 ou une version ultérieure](https://nodejs.org/en/download), rouvrez le terminal et exécutez `node -v` et `npx --version`.

## Vérifier avec une modification réelle

La conversation et le canevas de démonstration restent sur la page d’accueil. Le bouton de la démo ouvre Studio, où vous pouvez saisir votre propre demande.

Dans un nouveau projet, joignez une image et demandez à votre agent de la placer sur le canevas comme image principale et d’ajouter le titre « Printemps » en vert. Rechargez la page et vérifiez que vous pouvez déplacer séparément l’image et le titre.

Pour tester la [confirmation du remplacement](../agent-proposals/), joignez une image et demandez : « Remplace l’image principale par la pièce jointe en conservant sa position et son angle. » Accepter doit afficher la nouvelle image sans changer le nombre de calques ; refuser doit conserver l’originale.

## Enregistrer, sauvegarder et transférer les projets

Connect crée le dossier de données au premier lancement. Le terminal affiche son chemin sous `Project data directory`. L’option `--data-dir` est prioritaire sur `ARTIS_CONNECT_DATA_DIR`. Sans ces paramètres, la CLI utilise les chemins suivants.

- macOS · `~/Library/Application Support/Artis`
- Windows · `%LOCALAPPDATA%\Artis`
- Linux · `$XDG_DATA_HOME/artis`

Sous Linux, `~/.local/share/artis` est utilisé si `XDG_DATA_HOME` est absent. Vider le cache npm préserve les projets du dossier par défaut.

Appuyez sur Ctrl+C dans le terminal d’origine et attendez l’arrêt de Connect. Copiez tout le dossier de données en lieu sûr. Pour restaurer les projets, copiez la sauvegarde dans un nouveau dossier et ajoutez `--data-dir "/path/to/restored-copy"` à la commande initiale en indiquant le chemin réel. Conservez l’original jusqu’à la vérification des projets et des ressources.

### Si Connect ne peut pas ouvrir les données

Pour les données reconnues d’une préversion prise en charge, Connect affiche le dossier et le nombre de projets. Saisissez `y` pour déplacer les données dans un dossier de sauvegarde voisin dont le chemin s’affiche. Les anciens projets restent dans la sauvegarde. Entrée ou Ctrl+C annule l’opération et laisse les données en place.

Avec `--json` ou un terminal non interactif, aucune sauvegarde automatique n’a lieu. Pour un essai séparé, ajoutez `--data-dir "./artis-new"` et choisissez un nouveau dossier vide. Si la version est inconnue, vérifiez les mises à jour ou utilisez la version d’origine. Protégez la sauvegarde, qui peut contenir des identifiants.

## Déconnexion et reconnexion

- **Projet introuvable** : vérifiez `Project data directory` dans le terminal et réutilisez le même `--data-dir`. Ctrl+C arrête le service en conservant les projets enregistrés.
- **La page ne s’ouvre pas** : utilisez le lien d’association du terminal. Il est à usage unique, expire après 5 minutes et ne doit pas être partagé. L’autorisation du navigateur dure 8 heures par défaut et prend fin à l’arrêt du service. Relancez la commande pour obtenir un nouveau lien.
- **Agent introuvable** : vérifiez son installation et sa connexion au compte, puis relancez la détection dans Paramètres → Modèles et fournisseurs.
