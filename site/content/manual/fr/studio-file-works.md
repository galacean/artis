# Œuvres en fichiers : créer et réviser une page d’événement

Utilisez la page d’inscription à l’« Atelier créatif du week-end » pour réviser une même œuvre, restaurer des snapshots et fusionner les changements d’un collègue. Pour un simple prototype interactif, consultez [Design UI](../studio-ui-design/).

## 1. Vérifier les droits et l’emplacement

Il faut un agent connecté capable de créer des fichiers, comme Codex local. API Providers prend en charge le chat et le canevas, mais ne modifie pas directement les fichiers Web. Le projet reste dans le [service connecté](../studio-workspace/) ; changer de service ne le transfère pas.

## 2. Créer le projet et la première œuvre

Décrivez la page à l’agent général :

> Crée une page simple d’inscription.
> Événement : « Atelier créatif du week-end », samedi après-midi, lieu « À annoncer ».
> Ajoute présentation, programme et bouton d’inscription, sans inscription ni paiement réels.
> Génère les fichiers Web et place-les comme une œuvre sur le canevas actuel, pour que je puisse la modifier ensuite.

L’application vérifie les fichiers et les synchronise vers le canevas. Contrôlez le résultat avant la suite pour éviter de soumettre deux fois le même travail.

## 3. Vérifier l’œuvre et son enregistrement

Sélectionnez l’œuvre et ouvrez « Informations sur l’œuvre » dans la barre flottante pour consulter synchronisation et diagnostics.

| État | Signification | Action |
| --- | --- | --- |
| Vérification en cours | Les fichiers sont contrôlés | Attendre le résultat |
| Vérification réussie, synchronisation en attente | En attente d’enregistrement par le service | Garder la connexion |
| Synchronisée avec le projet et le canevas | Modification enregistrée et affichée | Vérifier contenu et apparence |
| Correction nécessaire | La nouvelle modification ne peut pas être appliquée | Transmettre le diagnostic à l’agent ; le contenu valide précédent peut rester |
| Conflit | Autre modification ou nouvelle version du projet | Conserver le brouillon et comparer |
| État de création indisponible | Le suivi ne peut pas être consulté | Vérifier le contenu enregistré et demander à l’agent de la conversation d’origine |

Vérifiez aussi l’enregistrement du canevas dans l’en-tête. Un ancien aperçu ne prouve pas que la nouvelle modification est enregistrée. Si l’œuvre n’apparaît pas, faites examiner les diagnostics dans la conversation d’origine.

## 4. Modifier le contenu ou la position

Poursuivez dans la même conversation :

> Rends le bouton vert et remplace le titre par « Transformer l’inspiration en œuvres ».
> Mets à jour l’œuvre originale en conservant sa position et sa taille sur le canevas.

L’application met à jour la même carte en préservant la disposition ajustée. Consultez [Modification du canevas](../canvas-editing/).

Sélectionnez une page web et cliquez sur **Modifier les fichiers de l’œuvre** dans la barre flottante. Dans le lecteur HTML intégré, cliquez sur un titre de l’aperçu statique pour modifier le texte, la couleur ou la taille de police. **Source** permet de modifier HTML et CSS ensemble. Enregistrez avant de changer de mode d’édition. Markdown et texte brut s’ouvrent dans l’éditeur générique. Les PDF et feuilles de calcul sont en lecture seule.

Si la source a changé ou si l’enregistrement échoue, conservez le texte et comparez la dernière version avant de fusionner.

Pour une page compilée avec React ou Vue, le bouton de modification directe est masqué. Demandez à l’agent de modifier le composant source, de recompiler et de mettre à jour la même carte. En cas d’échec, la dernière page enregistrée reste disponible. Vous pouvez poursuivre dans une autre conversation.

## 5. Enregistrer et restaurer « Premier brouillon »

Après synchronisation, enregistrez « Premier brouillon » dans « Snapshots du projet ». « Version actuelle » désigne un contenu identique au projet ; plusieurs noms peuvent correspondre au même contenu.

Déplacez la carte puis restaurez le brouillon. Si la nouvelle disposition n’avait pas encore de snapshot, un snapshot automatique avant restauration permet de la retrouver. Si vous l’aviez déjà nommée « Disposition 2 », restaurez ce snapshot : aucune copie supplémentaire n’est créée.

Supprimer un snapshot retire uniquement cette entrée, en conservant l’œuvre, le canevas et les autres snapshots.

La restauration actualise les œuvres enregistrées et le canevas partagé dans toutes les fenêtres connectées. Copiez les modifications non enregistrées et concertez-vous d’abord avec vos collègues. Avant de continuer, demandez à l’agent dans la conversation d’origine de lire le projet actualisé. Les snapshots excluent les brouillons non synchronisés. La restauration conserve l’historique du chat et ne relance pas les anciennes tâches. Voir [Enregistrer, récupérer et exporter](../studio-delivery/).

## 6. Fusionner des modifications simultanées

Zhou modifie la même page d’inscription alors que votre brouillon n’est pas encore synchronisé. Conservez votre texte et vos instructions, puis demandez à un agent ayant accès aux fichiers de comparer les versions.

> La page présente un conflit. Compare mon brouillon à la version enregistrée du projet.
> Garde mon bouton vert et intègre le lieu ajouté par mon collègue. Pose-moi la question avant de résoudre des demandes contradictoires sur un même texte.
> Vérifie la fusion et indique si elle est synchronisée avec le projet.

Si le fichier change encore, recommencez la comparaison. Vous décidez pour les fichiers non fusionnables et les exigences incompatibles. Attendez ensuite la vérification et la synchronisation.

## 7. Reprendre après une coupure ou reconstruction

- **Connexion perdue** : préservez les modifications en attente, gardez la page ouverte et rétablissez le service d’origine. Vérifiez projet et conversation avant de continuer.
- **Arrêt manuel** : contrôlez les résultats déjà enregistrés. L’arrêt ne les annule pas et une génération commencée peut consommer du quota.
- **Sandbox reconstruite** : la tâche d’origine se termine. Les services compatibles peuvent relire les œuvres enregistrées et les fichiers d’entrée ; brouillons non enregistrés et tâches interrompues ne sont pas garantis récupérables. Vérifiez l’œuvre puis envoyez une nouvelle tâche.
- **Modèle ou outil indisponible** : vérifiez fonctions du service, connexion au compte, droits et licences nécessaires. Reconnecter ne règle pas ces conditions à lui seul.
