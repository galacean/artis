# Enregistrer, récupérer et exporter

Après l'édition ou la génération, confirmez l'état du projet et choisissez ce qu'il faut livrer. L'enregistrement et l'exportation sont deux opérations distinctes : l'enregistrement préserve l'état du projet ou du canevas, tandis que l'exportation crée des fichiers téléchargeables.

## Enregistrement et synchronisation automatiques

Agent Studio synchronise et conserve automatiquement les modifications via le canevas de projet partagé. L'en-tête de l'espace de travail indique l'état de chargement ou d'enregistrement. Survolez un état d'échec pour examiner l'erreur et utilisez la commande de nouvelle tentative d'enregistrement. En haut à droite s'affichent également le nombre de canevas en ligne ou un état de reconnexion de la collaboration.

Les modifications manuelles issues de plusieurs fenêtres fusionnent dans le même canevas de projet. L'espace de travail ne vous demande plus de choisir entre une copie sur disque et une copie dans le navigateur. La sélection et la fenêtre d'affichage restent locales, et l'annulation suit les modifications initiées dans la fenêtre courante. Voir [Collaboration sur le canevas entre fenêtres](../studio-collaboration/).

Confirmez l'état d'enregistrement avant de fermer une fenêtre. En cas d'interruption, les modifications en attente restent dans la session courante : gardez la page ouverte, rétablissez la connexion et attendez la synchronisation. Les propositions de l'agent vérifient toujours la version et le contenu du canevas. Si une proposition devient obsolète ou si la soumission échoue, examinez le canevas actuel avant de demander une nouvelle proposition.

## Récupérer les tâches interrompues

Si une conversation est interrompue, vérifiez la connexion au service et rouvrez la conversation depuis l'historique. Un brouillon de conception d'interface inachevé propose **Continuer** ou **Abandonner** ; continuer réutilise le brouillon du projet, tandis qu'abandonner met fin à ce flux de travail. L'état des tâches multimédias reste dans la conversation d'origine ; l'espace de travail ne reprend pas les tâches multimédias. **Régénérer** crée une nouvelle tâche.

## Synchronisation des fichiers et archives du projet

Lors de la création de fichiers, consultez la synchronisation et les diagnostics dans « Informations sur la création ». Attendez l'état « Synchronisé avec le projet et le canevas » et vérifiez l'état d'enregistrement dans l'en-tête avant de sauvegarder une archive.

Dans le menu du projet en haut à gauche, ouvrez « Archives du projet » pour enregistrer ou restaurer les créations et le canevas synchronisés. Une restauration affecte toutes les fenêtres connectées : vérifiez sa portée avant de confirmer. Les brouillons non synchronisés ne figurent pas dans l'archive, et les conversations ainsi que les tâches en cours ne retrouvent pas leur état d'alors.

Après la restauration, demandez à l'Agent de prendre connaissance du projet actualisé ; en cas de conflit, conservez le brouillon, comparez et fusionnez. Voir [Créations sous forme de fichiers](../studio-file-works/) pour les étapes et la restauration du sandbox.

## Exporter une sélection

Sélectionnez le contenu du canevas et ouvrez « Exporter la sélection » ; la boîte de dialogue propose des formats et des paramètres selon le type d'élément.

| Contenu | Format et opération | Paramètres disponibles |
| --- | --- | --- |
| Images | PNG, JPEG, WebP ; export individuel ou combiné pour plusieurs images | Dimensions d'origine, prédéfinies ou personnalisées ; qualité JPEG/WebP |
| Groupe | PSD ou image | Paramètres du format choisi |
| Vidéo | MP4, GIF, aperçu JPEG | Dimensions personnalisées ; fréquence d'images GIF |
| Animation | Effects JSON | Options proposées dans la boîte de dialogue |
| Prototype HTML terminé | Téléchargement individuel ou ZIP | Vérifier les pages et ressources associées |

Les spécifications de conception s'exportent en Markdown ou ZIP depuis leur menu dédié ; un brouillon UI inachevé ne peut pas être exporté comme livrable terminé. Pour poursuivre les modifications, utilisez l'enregistrement et les archives du projet.

Vous pouvez suivre la progression de l'exportation ou l'annuler. En cas d'échec, vérifiez le message et les paramètres ; après réussite, ouvrez le fichier pour contrôler les dimensions, le cadrage et le contenu. Voir [Questions fréquentes](../faq/#enregistrement-et-exportation).

![Options du prototype HTML dans Exporter la sélection](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/pH1tQKk_Kq8AAAAAQNAAAAgADuimAQFr/original)

> Options du prototype HTML dans Exporter la sélection
