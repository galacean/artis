# Tutoriel : d'une idée à un livrable

Créez une affiche modifiable et un prototype d'inscription pour l'atelier créatif Luma. Pour livrer le code source d'une page web qui pourra être modifiée, consultez [Créations sous forme de fichiers](../studio-file-works/).

## 1. Préparer l'espace de travail

Le modèle de conversation et le service d'images de l'[espace de travail](../studio-workspace/) se configurent séparément. Sans service d'images, utilisez une image locale pour l'exercice. Saisissez la clé API uniquement dans les paramètres.

## 2. Créer un projet et discuter d'une direction

Commencez par demander à l'Agent de confirmer la direction graphique.

```text
为 Luma 创作工作坊设计一张竖版活动海报。
主题是“把灵感变成作品”，面向初次尝试 AI 创作的人。
先讨论视觉方向，用问题卡确认缺少的关键需求，再生成素材。
标题和说明文字需要在画布上单独编辑。
```

Le visuel principal, le titre et la description doivent être trois éléments distincts. Un texte intégré à une image bitmap ne peut pas être modifié séparément comme calque de texte.

## 3. Compléter et confirmer les exigences

Par exemple, demandez une image principale verticale et lumineuse, sans texte, avec de la place pour le titre en haut. Vérifiez le nombre d'images et les textes à conserver avant la génération. Si la demande est claire, l'Agent peut l'exécuter directement ; pour [examiner le plan](../studio-creative/) d'abord, précisez-le dans votre demande.

![Carte de questions avec choix d’images, réponses libres et confirmation](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/SHVlSL3N1NEAAAAAQXAAAAgADuimAQFr/original)

> Carte de questions avec choix d’images, réponses libres et confirmation

## 4. Construire une composition modifiable

Après la génération, vérifiez la carte de ressource et le canevas. Si le visuel principal y figure déjà, inutile de l'ajouter à nouveau ; sinon, faites glisser l'image sur le canevas. Génération réussie, ajout au canevas et enregistrement réussi sont trois états distincts.

Placez le titre et la description au-dessus de l'image principale. Si celle-ci masque le texte, vérifiez d'abord l'[ordre des calques](../canvas-editing/).

![Carte du résultat d’image générée et actions suivantes](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/sXeGS528tVMAAAAAQZAAAAgADuimAQFr/original)

> Carte du résultat d’image générée et actions suivantes

![Affiche générée sur le canevas anglais](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/cWnDTaEKoTAAAAAAQWAAAAgADuimAQFr/original)

> Affiche générée sur le canevas anglais

Un cadre de sélection et une barre de texte distincts indiquent un texte modifiable séparément ; l’image principale reste un bitmap. Vérifiez l’empilement et la lisibilité avant export.

Envoyez le titre comme référence à l'Agent en limitant la portée des modifications.

```text
把引用的标题向上移动一点，并提高字号。
保持主图、背景和说明文字不变。
```

Les modifications ne nécessitant pas de confirmation prennent effet automatiquement. Lorsqu'une [révision](../agent-proposals/) est nécessaire, vérifiez que la proposition ne concerne que le titre.

Recadrez une image depuis sa barre d'outils de sélection. L'extension nécessite un service d'images compatible ; examinez d'abord la capacité configurée et la zone d'extension. Annuler une modification du canvas n'annule pas une demande de génération soumise. Voir [Génération et réutilisation de médias](../studio-media/).

## 5. Vérifier la synchronisation et exporter l'affiche

Plusieurs fenêtres partagent le contenu du canevas, mais conservent chacune leur sélection, leur zoom et leur historique d'annulation.

Vérifiez l'état d'enregistrement dans la barre de titre avant de fermer ou d'actualiser. Si la reconnexion ou l'enregistrement échoue, gardez la page ouverte et résolvez le problème ; l'actualisation ne peut pas préserver les modifications non synchronisées.

Sélectionnez le contenu du livrable et ouvrez Exporter la sélection. Choisissez un format d'image et des dimensions ; exportez les images séparément ou ensemble selon le cas. Ouvrez le téléchargement pour vérifier la clarté et la composition. L'enregistrement préserve l'état modifiable du projet ; l'export crée un fichier de livraison. Voir [Enregistrer, récupérer et exporter](../studio-delivery/).

## 6. Créer un prototype d'inscription à un événement

Démarrez une nouvelle conversation dans le même projet et discutez des exigences avec l'agent général :

```text
为 Luma 创作工作坊制作桌面端报名页面，包含活动介绍、课程安排和报名表单。
先确认设计方向与图片策略，再生成交互原型。
表单仅用于演示，不连接真实报名服务。
```

Les préférences de conception UI permettent de choisir l'appareil cible et les spécifications de conception. Les dimensions par défaut sont 1440×900 sur ordinateur et 390×844 sur mobile.

Prévisualisez disposition et interactions, puis vérifiez si l’artefact est déjà inséré. Pour un autre design, référencez le prototype, décrivez les changements et précisez mise à jour ou alternative indépendante. Vérifiez noms et menus de version. Prévisualiser l’historique ne change pas la version montée sur le canevas.

![Contrôles UI Design pour prototype, ordinateur et système de design](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/pDSETYLJ5NsAAAAAQEAAAAgADuimAQFr/original)

> Contrôles UI Design pour prototype, ordinateur et système de design

![Systèmes de design intégrés et aperçu Artis Standard](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/IRFTT6K0SykAAAAAQJAAAAgADuimAQFr/original)

> Systèmes de design intégrés et aperçu Artis Standard

![Prototype d’inscription affiché sur le canevas](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/PhOBSpMHDV4AAAAAQXAAAAgADuimAQFr/original)

> Prototype d’inscription affiché sur le canevas

![Carte de l’artefact montrant v1 et Ajouté au canevas](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/idcUQKXBJtUAAAAAQHAAAAgADuimAQFr/original)

> Carte de l’artefact montrant v1 et Ajouté au canevas

Exportez en HTML ou ZIP et vérifiez la page décompressée et les assets. Les interactions de démonstration n'impliquent pas un backend métier connecté. Voir [Prototypes d'interface, visuels et systèmes de design](../studio-ui-design/) pour les autres types de sortie.

![Options du prototype HTML dans Exporter la sélection](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/pH1tQKk_Kq8AAAAAQNAAAAgADuimAQFr/original)

> Options du prototype HTML dans Exporter la sélection

Poursuivez avec la [consultation créative](../studio-creative/) ou les [fenêtres multiples](../studio-collaboration/), ou consultez la [FAQ](../faq/).
