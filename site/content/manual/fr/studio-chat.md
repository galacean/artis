# Conversations d'agent et contexte

Dans un espace de travail de projet, décrivez votre objectif créatif dans une conversation. L'agent peut utiliser le contexte du projet et du canevas fourni par le produit pour répondre ou proposer des opérations sur le canevas.

## Envoyer une tâche

Décrivez ce que vous souhaitez dans le composeur et envoyez-le. Consultez les messages et l'état de la tâche pendant son exécution ; utilisez l'action d'arrêt pour mettre fin à l'exécution en cours. Les questions ordinaires ne modifient pas automatiquement le canevas.

Les [extensions](../studio-plugins/) peuvent ajouter des modes à l’accueil et à la discussion du projet. Les choix en attente sont conservés quand vous changez de mode. Après l’envoi, le mode utilisé retrouve ses valeurs par défaut.

Dans Agent Studio, appuyez sur Entrée pour envoyer et sur Maj+Entrée pour insérer un saut de ligne. Pendant l'exécution, le champ de saisie est désactivé et le bouton d'envoi devient un bouton d'arrêt. Une fois la tâche terminée, consultez la réponse et son activité, puis vérifiez le canevas et la création ; la mention « terminé » dans la conversation ne remplace pas l'enregistrement du résultat.

Si une réponse contient des actions suggérées cliquables, en choisir une l'envoie comme tâche de suivi. Si elle contient une carte de question structurée, renseignez ses champs obligatoires avant de soumettre. Attendez la fin de l'exécution en cours avant de modifier le runtime ou le fournisseur, afin que la tâche suivante soit envoyée à l'environnement prévu.

## Pièces jointes et références d'éléments du canevas

Utilisez les contrôles disponibles pour joindre des fichiers ou référencer des éléments pertinents du canevas comme contexte. Les références d'éléments aident l'agent à se concentrer sur un objet. Avant l'envoi, vérifiez que les pièces jointes et les références correspondent à la tâche.

Le trombone permet de sélectionner des fichiers de différents types ; vous pouvez aussi glisser des fichiers ou coller des images. Chaque message accepte jusqu'à 8 pièces jointes de 100 MiB maximum chacune. Leur nom ou leur miniature apparaît après l'ajout et vous pouvez les retirer avant l'envoi. Les pièces jointes ne créent pas automatiquement de cartes sur le canevas. Une carte de fichier ajoutée à la conversation depuis le canevas est transmise avec le message ; les références sont effacées lorsque vous changez de conversation.

Pour lire des PDF, des feuilles de calcul ou d'autres fichiers, choisissez un Agent capable de lire les fichiers. Un Agent sans cette capacité ne reçoit que les images prises en charge et au maximum 64 KiB de texte au total ; s'il signale qu'il ne peut pas lire un fichier, changez d'Agent ou collez le texte pertinent. Le fichier original reste dans le projet. La prévisualisation d'un fichier sur le canevas ne garantit pas que l'Agent choisi puisse le lire.

## Langue de la conversation

Les nouvelles tâches utilisent par défaut la langue d'affichage définie dans « Paramètres → Général » pour les explications, les résumés et les questions interactives. Vous pouvez demander une autre langue de conversation et spécifier une langue distincte pour l'œuvre. Le changement d'interface ne traduit pas les messages existants ni les sorties enregistrées ; la soumission d'un formulaire interactif poursuit la conversation dans la langue d'affichage actuelle.

## Historique des conversations et interruptions

Un projet peut contenir plusieurs conversations. Utilisez le contrôle d'historique pour basculer vers une conversation existante ou la poursuivre. Si la connexion est interrompue, suivez l'invite de reconnexion et vérifiez les messages récents ainsi que l'état de l'exécution avant de renvoyer une tâche.

Agent Studio bloque le changement de projet et de conversation pendant que l'Agent attend le résultat d'une commande ou qu'une proposition est en cours de validation ou d'application. Après un arrêt, vérifiez si certaines opérations ont déjà été effectuées avant de poursuivre ou de renvoyer la demande.

Si l'agent renvoie une proposition de canevas, poursuivez avec [Examiner et appliquer les propositions](../agent-proposals/). Pour les questions structurées ou les cartes d'interaction, fournissez les informations demandées dans l'interface.

## Passer de la discussion à l'exécution

L'Agent généraliste convient aux consultations, aux modifications du canevas et aux demandes de médias. « Conception UI » permet de choisir des préférences de livrable, d'appareil et de spécification ; vous pouvez toujours saluer l'Agent et discuter après ce choix. Le processus de conception ne démarre qu'à la demande explicite de création ou de modification d'une page. Un aperçu apparaît sur le canevas lorsqu'un brouillon existe, et une option de reprise est proposée lorsque la conception peut être poursuivie. Pour discuter d'abord, précisez « Propose seulement une solution, sans générer ni modifier ». Suivez [Consultation créative et confirmation](../studio-creative/) pour les cartes de questions et [Examiner et appliquer les propositions](../agent-proposals/) pour les propositions de canevas.

Les propositions valides sans exigence de confirmation s'exécutent automatiquement ; le bouton « Appliquer » n'apparaît donc pas pour chaque modification. Les artefacts générés ne sont pas nécessairement ajoutés au canevas.

Un Agent capable de créer des fichiers peut générer des pages web et d'autres créations, automatiquement synchronisées avec le canevas après vérification, sans devoir cliquer sur « Ajouter » pour chacune. Pour poursuivre les modifications, précisez « Mets à jour la création d'origine en conservant la disposition du canevas ». Voir [Exercice : page d'événement](../studio-file-works/).

![Carte de questions avec choix d’images, réponses libres et confirmation](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/SHVlSL3N1NEAAAAAQXAAAAgADuimAQFr/original)

> Carte de questions avec choix d’images, réponses libres et confirmation

![Référence du canevas et suppression encadrées en rouge](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/TefzQpmeLEwAAAAAQFAAAAgADuimAQFr/original)

> Référence du canevas et suppression encadrées en rouge

Avant d'envoyer une image, vérifiez sa miniature et assurez-vous que l'Agent choisi prend en charge la vision.

## Consulter l'utilisation

Les pieds de page de l'assistant affichent l'utilisation lorsqu'elle est rapportée, avec les détails d'entrée et de sortie du modèle et les statistiques média. « Partielle » ou « Inconnue » signifie que certains services n'ont pas fourni de données complètes, et non une consommation nulle ni un montant facturé. La régénération démarre une nouvelle tâche, et l'arrêt ne garantit pas qu'un service externe ne l'a pas acceptée.
