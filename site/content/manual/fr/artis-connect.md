# Connecter votre agent local avec Artis Connect

Après association, Studio peut accéder aux projets locaux et lancer des tâches. Associez uniquement des sites fiables. Les projets et fichiers restent sur votre ordinateur ; l’agent peut transmettre les instructions et fichiers utiles au service de modèles et consommer le quota de votre compte.

## Première connexion

1. Exécutez `node -v` et vérifiez la version 24 ou supérieure. Avec nvm, vous pouvez lancer `nvm use 24`. L’agent doit être connecté à son compte et utilisable dans ce même terminal.
2. Ouvrez Artis App sur le site et copiez la commande. Conservez l’adresse complète et les guillemets après `--app-url`. L’adresse contient le chemin de déploiement et le port.
3. Choisissez le répertoire selon le tableau. Gardez le terminal ouvert, vérifiez le site dans le nouvel onglet et autorisez l’accès au réseau local lorsque le navigateur le demande.

| Début de commande | Où l’exécuter |
| --- | --- |
| `pnpm app:connect` | À la racine du dépôt Artis. Nécessite pnpm 10+. Exécutez d’abord `pnpm install --frozen-lockfile`. Les éléments manquants sont compilés automatiquement ; aucun lien global n’est nécessaire. |
| `npx` | Exécutez la commande complète dans n’importe quel répertoire. npx récupère la version publiée indiquée par le site, sans télécharger les sources. |

Une même compilation utilise le même début de commande en aperçu local et sur HTTPS. Pour reconnecter, copiez à nouveau la commande de la page d’association actuelle. Si vous utilisiez `--data-dir`, ajoutez à la fin l’argument du répertoire d’origine.

## Vérifier avec une modification réelle

La conversation et le canevas de démonstration restent sur la page d’accueil. Le bouton de la démo ouvre Studio, où vous pouvez saisir votre propre demande.

Dans un nouveau projet, joignez une image et demandez à votre agent de la placer sur le canevas comme image principale et d’ajouter le titre « Printemps » en vert. Rechargez la page et vérifiez que vous pouvez déplacer séparément l’image et le titre.

Pour tester la [confirmation du remplacement](../agent-proposals/), joignez une image et demandez : « Remplace l’image principale par la pièce jointe en conservant sa position et son angle. » Accepter doit afficher la nouvelle image sans changer le nombre de calques ; refuser doit conserver l’originale.

## Déconnexion et reconnexion

- **Projet introuvable** : vérifiez `Project data directory` dans le terminal et réutilisez le même `--data-dir`. Ctrl+C arrête le service en conservant les projets enregistrés.
- **La page ne s’ouvre pas** : utilisez le lien d’association du terminal. Il est à usage unique, expire après 5 minutes et ne doit pas être partagé. L’autorisation du navigateur dure 8 heures par défaut et prend fin à l’arrêt du service. Relancez la commande pour obtenir un nouveau lien.
- **Agent introuvable** : vérifiez son installation et sa connexion au compte, puis relancez la détection dans Paramètres → Modèles et fournisseurs.
