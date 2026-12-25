# FAQ

Trouvez une réponse par flux de travail. Les étapes de cette page décrivent Agent Studio ; les hôtes intégrés exposent les outils et paramètres définis par leur intégration.

## Canevas et édition

### Pourquoi certains outils sont-ils indisponibles ?

Dans Agent Studio, les outils deviennent disponibles une fois le canevas chargé et selon la sélection en cours. Effacez la sélection ou choisissez un élément prenant en charge l'action, et vérifiez si un agent applique une opération sur le canevas. Les hôtes intégrés n'affichent que leurs outils configurés.

### J'ai perdu du contenu après un zoom. Que dois-je faire ?

Dans Agent Studio, utilisez **Ajuster le canevas** pour visualiser la composition globale ou sélectionnez un élément et utilisez **Cibler la sélection**. Choisissez un niveau de zoom dans le menu en haut du canevas. Les hôtes intégrés placent les contrôles selon leur propre interface.

### Pourquoi l'annulation n'a-t-elle pas restauré l'état attendu ?

L'annulation inverse les opérations enregistrées dans l'historique d'édition. Dans Agent Studio, les tâches de génération et le chargement de ressources externes ne sont pas enregistrés comme des commandes d'édition de canevas uniques ; les hôtes intégrés définissent leur propre portée d'historique. Vérifiez le canevas actuel avant d'annuler à plusieurs reprises pour éviter de revenir sur des modifications non liées.

### Une image ou une vidéo importée n'apparaît pas. Que dois-je faire ?

Confirmez que le format est pris en charge, que le fichier est accessible et que le canevas est déverrouillé. Attendez le chargement de la ressource ; si l'échec persiste, sélectionnez à nouveau le fichier et vérifiez les limites du produit.

## Collaboration avec l'agent

### L'agent a répondu, mais le canevas n'a pas changé. Est-ce normal ?

Oui. Une conversation ordinaire ne modifie pas le canevas. Les propositions doivent passer la validation ; les opérations valides sans exigence de confirmation s'exécutent automatiquement, tandis que les autres attendent que vous les appliquiez ou les rejetiez. Un artefact généré n'est pas nécessairement ajouté au canevas.

### Pourquoi une suggestion indique-t-elle que le canevas a changé ?

Lorsque la révision du canevas change après la création d'une proposition, celle-ci devient obsolète et ne peut pas être appliquée. Vérifiez le canevas actuel et demandez à l'agent de créer une proposition à partir de son état le plus récent.

### Pourquoi une opération nécessite-t-elle une confirmation ?

La proposition liste les cibles des suppressions, remplacements et modifications en masse. Vérifiez chaque cible et l'impact, puis suivez la confirmation du produit. Rejetez la proposition en cas de doute.

### Pourquoi le canevas est-il verrouillé pendant le travail de l'agent ?

Agent Studio verrouille les contrôles d'édition dans la fenêtre courante pendant l'application des opérations sur le canevas. Attendez la fin et inspectez le résultat. Les autres fenêtres collaborant peuvent toujours éditer, et les validations de proposition disposent d'une vérification de version distincte. Après un échec, inspectez les éventuelles modifications partielles avant de continuer. Les hôtes intégrés définissent leur propre comportement de verrouillage.

## Espace de travail et génération

### Comment changer la langue ou le thème ?

Ouvrez « Paramètres → Général », choisissez une langue d'affichage et un thème, ou suivez le système. La langue suit le navigateur par défaut. Le changement préserve les brouillons et les tâches en cours sans traduire les messages ou les créations existants. Voir [Paramètres de l'espace de travail](../studio-workspace/#langue-daffichage-thème-et-notifications).

### Pourquoi ne puis-je pas envoyer de message ?

Vérifiez d'abord la connexion au service, puis la disponibilité de l'Agent sélectionné. Avec API Providers, vérifiez la clé API, l'adresse du service et la configuration du modèle.

### Quel agent peut modifier les fichiers du projet ?

Choisissez un agent ayant accès aux fichiers, comme Codex local ou un agent distant avec espace de travail. Vérifiez connexion au compte et droit d’exécution. API Providers aide dans le chat et le canevas sans lire ni écrire directement vos fichiers.

### Pourquoi mon projet a-t-il disparu après la connexion à un autre service ?

Chaque service garde ses propres projets. Vérifiez l’adresse et reconnectez le service d’origine. Si vous aviez choisi un `--data-dir`, réutilisez-le. Créer un projet homonyme laisse les anciennes données sur l’ancien service. Pour migrer, utilisez la méthode de l’opérateur.

### Pourquoi le canevas affiche-t-il encore l'ancien contenu après la génération d'un fichier ?

Sélectionnez la création et ouvrez « Informations sur la création » dans sa barre d'outils flottante pour consulter la synchronisation et les diagnostics. Le canevas peut encore afficher le dernier contenu enregistré ; attendez « Synchronisé avec le projet et le canevas » avant de vérifier. Si une nouvelle création n'apparaît pas ou si l'état de l'espace de travail est indisponible, demandez à l'Agent de la conversation d'origine de vérifier et réparer ; en cas de conflit, conservez et fusionnez le brouillon. Voir [Exercice : page d'événement](../studio-file-works/).

### Puis-je connecter Artis en ligne avec une commande npx ?

Si la page d'appairage affiche `npx`, copiez la commande complète. Si elle affiche `pnpm app:connect`, exécutez-la à la racine du dépôt Artis après avoir installé ses dépendances. Aucune des deux méthodes ne nécessite d'installer le CLI globalement. Voir le [guide de connexion Artis Connect](../artis-connect/).

### Pourquoi aucun modèle n'est-il disponible après la configuration d'un fournisseur ?

Vérifiez la clé API, l'URL de base et si le compte peut lister les modèles. Si un fournisseur prédéfini ne peut pas découvrir les modèles, saisissez un ID de modèle personnalisé lorsque les paramètres le permettent. Attendez le statut enregistré avant d'envoyer une tâche.

### Pourquoi la génération d'images, de vidéos ou d'audio est-elle indisponible ?

Les services multimédias sont configurés séparément du service d'agent. Vérifiez le fournisseur multimédia, le modèle et la prise en charge du type de sortie demandé, puis attendez l'enregistrement des paramètres avant de réessayer.

### Pourquoi un artefact d'interface généré n'est-il pas apparu sur le canevas ?

La génération et l'attachement sont des étapes distinctes. Prévisualisez l'artefact, puis choisissez de l'ajouter ou de basculer vers la révision souhaitée. Attendez le statut attaché avant de supposer que le canevas a changé.

### Que dois-je faire si une conversation ou une tâche de conception d'interface est interrompue ?

Vérifiez d'abord la connexion au service local. Récupérez une conversation depuis son historique ou reconnectez le contrôle. Un brouillon de conception d'interface inachevé peut être repris ou abandonné.

## Enregistrement et exportation

### Comment confirmer que les modifications de plusieurs fenêtres sont enregistrées ?

Les modifications de canevas d'un même projet fusionnent par synchronisation. Vérifiez le nombre de participants en ligne et l'état d'enregistrement dans l'en-tête. Si la collaboration se reconnecte ou si l'enregistrement échoue, gardez la fenêtre ouverte, vérifiez le service local et attendez la récupération. Évitez de fermer ou d'actualiser avant la fin de la synchronisation. Voir [Collaboration sur le canevas entre fenêtres](../studio-collaboration/).

### Pourquoi une proposition d'agent n'a-t-elle pas pu être validée après qu'une autre fenêtre a modifié le canevas ?

Les modifications manuelles peuvent fusionner, mais les propositions d'agent vérifient toujours la version et le contenu au moment de la validation. Si le canevas partagé change après la création d'une proposition, synchronisez et inspectez le résultat actuel, puis demandez à l'agent de générer une nouvelle proposition.

### Pourquoi ma sélection est-elle absente des options d'exportation ?

La boîte de dialogue d'exportation liste les formats pris en charge par type d'élément. Les artefacts d'interface inachevés et les systèmes de conception ne font pas partie des exportations de sélection de canevas. Vérifiez les groupes d'éléments de la boîte de dialogue et confirmez la sélection.

### Que dois-je faire si l'exportation échoue ?

Vérifiez que le contenu et le format sélectionnés sont pris en charge, que les dimensions requises sont complètes et que vous avez lu l'erreur de la boîte de dialogue. Les effets et les prototypes doivent finir de se générer avant l'exportation.

Si le problème persiste, notez la version du produit, les étapes de reproduction et l'erreur de l'interface, puis contactez l'équipe d'assistance du produit hôte.

## Exigences, versions et utilisation

### Pourquoi certaines modifications n'ont-elles pas de bouton « Appliquer » ?

Studio exécute automatiquement les opérations valides qui ne nécessitent aucune confirmation. Demandez explicitement une discussion sans modifications lorsque c'est nécessaire. Les opérations nécessitant une confirmation, comme la suppression ou le remplacement, attendent une décision. Voir [Propositions](../agent-proposals/).

### Pourquoi ajouter un artefact après avoir confirmé les exigences ?

Les exigences autorisent la génération, la confirmation sur le canevas examine les modifications spécifiques, et l'ajout/le basculement d'un artefact sélectionne la sortie utilisée sur le canevas. Ce sont des décisions distinctes ; voir [consultation](../studio-creative/).

### Où générer un système de conception ?

Demandez à l'agent général et complétez la consultation et la confirmation, puis sélectionnez le résultat parmi les spécifications du projet dans une tâche d'interface ultérieure. Les sorties des raccourcis sont uniquement des prototypes ou des maquettes visuelles. Voir [Spécifications de conception](../studio-ui-design/).

### Pourquoi l'utilisation est-elle partielle ou inconnue ?

Certains services de modèles ou multimédias ne fournissent pas de statistiques complètes. Inconnu ne signifie pas zéro ni un montant de facturation exact. L'arrêt ou l'annulation des modifications de canevas ne retire pas une génération payante acceptée.

### Mon produit doit-il adopter l'ensemble de Studio ?

Non. Utilisez Artis seul, ou ajoutez le SDK Agent public et votre service de modèle. Studio complet est un autre parcours de référence. Voir la [présentation pour les développeurs](../developer-overview/).
