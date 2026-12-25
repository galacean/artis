# Connecter votre propre agent

Les produits disposant déjà d'un service de chat et de modèle peuvent adopter uniquement Artis et le SDK Agent public. Ce tutoriel ne nécessite ni le démon Studio, ni SQLite, ni `packages/app-protocol`. Commencez par [monter le canevas](../developer-artis/), puis consultez le [contrat Bridge](../canvas-agent/).

## Attribuer les responsabilités client et serveur

Le navigateur est responsable d'Artis, des instantanés, de la validation, de la confirmation et de l'exécution. Votre service est responsable des identifiants de modèle, des prompts, des appels d'outils et des enregistrements de conversation. Échangez le contexte, les propositions et les accusés de réception au format JSON.

![Snapshot, proposition, validation, décision de l’hôte, exécution et reçu](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/tUzPSZmsrJcAAAAAQDAAAAgADuimAQFr/original)

> Snapshot, proposition, validation, décision de l’hôte, exécution et reçu

Votre backend doit disposer d'opérations permettant d'obtenir une proposition à partir d'un message et d'un instantané, et d'accepter un accusé de réception d'exécution et de poursuivre la tâche du modèle. Il s'agit d'opérations définies par l'hôte, et non de points de terminaison HTTP du SDK.

## Créer un Bridge et suivre le contexte

Créez un Bridge après qu'Artis a terminé avec succès `run()` :

```ts
import { createArtisCanvasBridge } from '@galacean/artis-agent-sdk'

const bridge = createArtisCanvasBridge(artis, {
  allowedResourceDomains: ['assets.example.com'],
})

const snapshot = await bridge.getSnapshot()
const unsubscribe = bridge.subscribe(delta => {
  // Notify the host context store; send a fresh snapshot before each task.
})

// On unmount: unsubscribe(), bridge.dispose(), then artis.dispose().
```

Remplacez `assets.example.com` par vos domaines d'actifs HTTPS et gérez l'accès, les redirections et le cycle de vie. Gardez les clés de modèle hors du frontend, des instantanés et des arguments d'outils.

Les instantanés incluent les éléments, la sélection, la fenêtre d'affichage, la révision et les capacités de commande. Limitez le contexte tout en préservant les ID et les champs de protocole. Un instantané tronqué n'est pas un document complet. Les changements de sélection n'incrémentent pas la révision du document, et les abonnements ne remplacent pas une lecture fraîche avant l'envoi.

## Analyser, examiner et exécuter

`HostAgentTransport` ci-dessous est implémenté par votre application. L'exemple traite une seule proposition ; `confirm()` fournit votre interface d'examen. Un modèle peut d'abord renvoyer une réponse ordinaire, il faut donc distinguer les réponses des propositions dans l'application environnante.

```ts
import type { createArtisCanvasBridge, CanvasCommandValidation } from '@galacean/artis-agent-sdk'
import { parseCanvasCommandProposal } from '@galacean/artis-agent-sdk/protocol'
import type { CanvasCommandProposal, CanvasCommandResult, CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol'

type HostAgentTransport = {
  requestProposal(input: { message: string; snapshot: CanvasSnapshot }): Promise<unknown>
  confirm(proposal: CanvasCommandProposal, validation: CanvasCommandValidation): Promise<boolean>
  recordResult(result: CanvasCommandResult): Promise<void>
}

export async function runCanvasTask (
  bridge: ReturnType<typeof createArtisCanvasBridge>,
  host: HostAgentTransport,
  message: string,
): Promise<CanvasCommandResult> {
  const snapshot = await bridge.getSnapshot()
  const raw = await host.requestProposal({ message, snapshot })
  const proposal = parseCanvasCommandProposal(raw)
  const validation = await bridge.validate(proposal)

  async function reportWithoutExecution (
    status: 'rejected' | 'stale' | 'unsupported',
    errorCode: string,
  ): Promise<CanvasCommandResult> {
    const current = await bridge.getSnapshot()
    const result: CanvasCommandResult = {
      proposalId: proposal.proposalId,
      status,
      previousCanvasRevision: current.canvasRevision,
      canvasRevision: current.canvasRevision,
      commands: proposal.commands.map(command => ({
        commandInstanceId: command.commandInstanceId, status, errorCode,
      })),
      affectedElementIds: [],
      snapshot: current,
      errorCode,
    }
    await host.recordResult(result)
    return result
  }

  if (validation.status !== 'valid') {
    return reportWithoutExecution(validation.status, 'HOST_VALIDATION_FAILED')
  }
  if (validation.requiresConfirmation && !await host.confirm(proposal, validation)) {
    return reportWithoutExecution('rejected', 'USER_REJECTED')
  }

  // execute() checks the current canvas again; confirmation is owned by the host.
  const result = await bridge.execute(proposal)
  await host.recordResult(result)
  return result
}
```

L'exemple exécute automatiquement les opérations qui ne nécessitent aucune confirmation. Vous pouvez exiger une confirmation pour toutes les opérations, mais vous ne devez jamais ignorer `validation.requiresConfirmation`. Affichez les cibles, la portée et les modifications validées plutôt que seulement le résumé du modèle.

Un hôte de production doit également lier les réponses entrantes à l'utilisateur, au projet, à l'exécution et à la proposition en attente actuels. L'analyse n'établit pas l'identité métier. Réexaminez si la politique ou les cibles changent pendant la confirmation : la validation au moment de l'exécution n'obtient pas d'autorisation utilisateur supplémentaire.

## Forme de la proposition et outils du modèle

Utilisez le type et le parseur publics `CanvasCommandProposal` comme contrat d'outil. Cet exemple à commande unique cible un titre dans l'instantané actuel :

```ts
const proposal: CanvasCommandProposal = {
  proposalId: crypto.randomUUID(),
  runId: 'host-run-1',
  baseCanvasRevision: snapshot.canvasRevision,
  intent: 'Move the existing headline',
  risk: 'low',
  requiresConfirmation: false,
  commands: [{
    commandInstanceId: crypto.randomUUID(),
    commandId: 'transform.move',
    args: { itemIds: ['title'], deltaPosition: [24, 0] },
  }],
}
```

`title` doit exister. Découvrez les commandes autorisées à partir des capacités de l'instantané ; ne laissez pas le modèle les inventer. La politique du SDK/hôte valide le risque, les cibles, les arguments et la confirmation. Gardez les réponses, les appels d'outils et les accusés de réception séparés : une affirmation selon laquelle le canevas a changé n'est pas un accusé de réception d'exécution.

## Gérer les échecs, la concurrence et les nouvelles tentatives

| Résultat | Action de l'hôte |
| --- | --- |
| `stale` | Lire un nouvel instantané et demander une proposition mise à jour ; ne jamais forcer une ancienne proposition en modifiant sa révision |
| `unsupported` / `rejected` | Expliquer le résultat et ajuster les commandes ou les cibles ; signaler le rejet de l'utilisateur pour que le modèle ne reste pas en attente |
| `failed` | Inspecter l'instantané, `persistent` et `recovery` pour détecter des changements ou un retour arrière incomplet |
| `applied` avec signalement échoué | Conserver l'accusé de réception et réessayer le signalement, plutôt que de régénérer l'opération |

Dédupliquez par `proposalId` ; ne réutilisez jamais un ID pour des charges utiles différentes. La mise en cache du Bridge est limitée et locale à l'instance. Persistez les enregistrements de proposition/accusé de réception, sérialisez les écritures locales et utilisez un enregistrement de tâche ou une boîte d'envoi si nécessaire. L'annulation, la déconnexion, le changement de projet et le démontage nécessitent également d'annuler les requêtes ou de rejeter les réponses tardives.

Plusieurs commandes forment un plan atomique uniquement lorsque les capacités le permettent ; les effets asynchrones arbitraires ne sont pas transactionnels. Les hôtes multiutilisateurs ont également besoin de révisions partagées et de validations conditionnelles au-delà d'un `canvasRevision` local au navigateur.

## Aller plus loin

Les commandes personnalisées nécessitent à la fois l'enregistrement Artis et les métadonnées SDK/hôte ; voir [Étendre Artis](../developer-extensions/). Pour les cartes de consultation, les révisions d'interface, les médias et les services de projet, lisez [Intégration Studio](../developer-studio-integration/). Ces modules sont facultatifs pour une connexion d'agent de base.
