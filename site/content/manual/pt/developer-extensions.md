# Estender o Artis e as Interações do Canvas

Prefira compor namespaces públicos do Artis. Não modifique Store, Player, `GizmoManager.activeGizmos` ou a fiação interna. Prefixe os IDs de extensão com o namespace de negócio, como `vendor.review.set`, para evitar colisões com Commands, States, Gizmos e Configs internos.

## Escolha um Ponto de Extensão

| Requisito | Ponto de extensão | Histórico |
| --- | --- | --- |
| Armazenar metadados de negócio em um item | Command `item.updateExtension` | Desfazível |
| Adicionar uma ação de negócio desfazível | `artis.command.registerCommand` | Definido pelo Command |
| Importar imagens, vídeo ou Effects locais | `ArtisOptions.assetImportProvider` + `asset.import` | Desfazível |
| Adicionar um tipo de HTML Card | `artis.htmlCard.registry.register` | Definido pelos comandos de edição de Card |
| Adicionar um State de ferramenta ou interação de canvas | `artis.states` + `artis.gizmos` | O State pode isolar o Histórico |
| Adicionar um atalho de teclado | `artis.keybinding.register` | Depende do Command vinculado |
| Gerenciar um bundle de extensão não carregável | Ciclo de vida do host ou `PluginSystem<Artis>` | Definido pela extensão |
| Alterar a aparência de uma ferramenta interna | `ArtisOptions.gizmoConfigs` | Não |

Estenda `ArtisItemMap` e chame `item.registerItemAdapter()` antes de `run()` para adicionar tipos de elemento usando o fluxo existente de comandos e histórico.

### Contrato de herança do editor

Para criar um editor próprio, estenda `BaseArtis` e implemente `createStore()` e `createInstance()`. Um `BaseStore` próprio implementa `items` e `unbind()`. Ao usar `Artis` ou `SceneArtis` diretamente, componha funcionalidades pelos pontos de extensão públicos.

Reutilize o fluxo `run()` da classe base. Os hooks de construção executam dentro de `super()`, antes da inicialização dos campos da classe derivada. Crie objetos State independentes para cada instância e chame o método `super` correspondente ao sobrescrever `prepareGizmo()` ou `onReady()`.

Para `recreate()`, `createInstance()` deve criar a mesma variante e reinstalar as extensões da instância. Capture as edições antes da liberação com `captureRecreationInitializer()`. Libere os recursos próprios em `disposeVariantResources()` e retorne a Promise de limpeza.

## Metadados e Commands

`ItemSchema.extension` armazena dados de negócio seguros para JSON que não são propriedades de renderização. Use o Command interno quando a alteração precisar entrar no Histórico, disparar sincronização de dados e ser gravada de volta no JSON do SceneArtis:

```ts
const command = artis.command.execute('item.updateExtension', {
  itemId: 'title',
  extension: { 'vendor.review': { status: 'approved' } },
  mode: 'merge',
})
await command.completion
```

`merge` mescla campos de primeiro nível; `replace` substitui todo o objeto de extensão. Não armazene nós DOM, funções, referências circulares, Player Items ou objetos binários grandes. `operations.setItemExtension()` e `deleteItemExtensions()` gravam diretamente e não criam entradas no Histórico.

Um Command personalizado deve capturar seu snapshot de pré-execução e implementar `execute()`, `undo()` e `redo()`. Envolva a execução em uma função de negócio tipada: a anotação de parâmetro de uma factory personalizada não restringe IDs de Command em string arbitrários em outros pontos de chamada. Evite sobrescrever IDs internos. Commands personalizados são registrados em traces de diagnóstico por padrão; defina `recordable: false` para comandos técnicos internos. `cancelBatch()` apenas cancela a agregação do Histórico; ele não reverte comandos filhos já executados.

## Importar Assets Locais

Importações locais de `File` exigem um `assetImportProvider` durante a construção:

```ts
const provider: ArtisAssetImportProvider = {
  async uploadAsset ({ kind, file, signal }) {
    const form = new FormData()
    form.append('kind', kind)
    form.append('file', file)
    const response = await fetch('/api/assets', { method: 'POST', body: form, signal })
    if (!response.ok) throw new Error(`upload failed: ${response.status}`)
    return await response.json() as { url: string }
  },
  async prepareEffect ({ file }) {
    return { file, warnings: [] }
  },
}
```

Passe `signal` para requisições de rede para que o cancelamento ou o descarte da instância possa abortar o I/O. Retorne uma URL persistente não vazia; não persista uma URL temporária válida apenas na página atual. A preparação de Effect pode retornar um arquivo substituto, dimensões e avisos.

## HTML Cards

Card Types mapeiam um `cardType` persistido para HTML em tempo de execução e devem ser registrados antes de criar o Card Item correspondente. Os modos de conteúdo são `inline`, `dom` e `document` com múltiplos arquivos. Aplique atualizações com `artis.htmlCard.patch()`; chame `refresh()` quando nenhum handler de patch estiver disponível. Valide o `source` acordado em mensagens de iframe. Aplique sandbox a HTML não confiável e sanitize-o antes de inseri-lo no DOM.

Antes de cancelar o registro de um Card Type, certifique-se de que nenhuma instância desse tipo permaneça no canvas e então chame `artis.htmlCard.registry.unregister(type)`.

## States e Gizmos

Adicione instâncias de `BaseState` com `options.states` e defina o ID do State inicial com `defaultState`. Os IDs dos States devem ser únicos. `Artis` oferece as ferramentas integradas `imageCut`, `imageExpand`, `imageMask` e `imageTextEdit`.

O State gerencia o ciclo de vida da ferramenta; o Gizmo trata de desenho, hit testing e entrada. Uma extensão simples pode registrar atomicamente uma factory de State e Gizmo:

```ts
const registration = artis.states.registerBundle({
  gizmos: [['vendor.review-guide', ({ owner }) => new ReviewGuideGizmo(owner)]],
  states: [new BaseState('vendor.review', 'Review', {
    gizmos: ['vendor.review-guide'],
  })],
})

artis.states.activate('vendor.review')
// Leave the bundle's State before disposing the registration.
artis.states.activate('move')
registration.dispose()
```

`registerBundle()` reverte se qualquer etapa de registro falhar. Use `replace()` explicitamente para um ID existente; não reutilize instâncias de Gizmo vinculadas ao ciclo de vida. Ferramentas complexas podem estender `BaseState` e implementar `onEnter/onExit/onSuspend/onResume`; use `push()/pop()` para substituições temporárias. Consulte a [API do Artis](../../api/artis/) para ordenação de State/Gizmo, ciclo de vida de ferramentas e diferenças do SceneArtis.

## Ciclo de Vida de Plugins

Componha plugins de produto no lado do host. Plugins podem declarar dependências e implementar `activate/deactivate`; desative-os antes de descartar o Artis. Estenda `BaseArtis` apenas ao implementar uma nova variante de fonte de dados e manter os contratos completos de Renderer, Item, State, Gizmo, eventos, recuperação e descarte.

Consulte [Atalhos de Teclado](../developer-keybindings/), [GizmoConfig](../developer-gizmo-config/) e [Eventos](../developer-events/) para detalhes de integração relacionados.

## Notas de Implementação

### Commands Personalizados

Para IDs de Command internos, `registerCommand()` verifica os argumentos da factory e o tipo de retorno concreto em relação a `CommandRegistry`. Para IDs personalizados, anote a factory com `(args: Args) => ...` ou `CommandFactory<Args, Result>`.

Um Command personalizado deve capturar seu snapshot de pré-execução e implementar `execute()`, `undo()` e `redo()`. Após o registro, envolva a execução em uma função de negócio tipada:

```ts
type SetReviewArgs = { itemId: string; reviewed: boolean }

function setReviewed (artis: Artis, args: SetReviewArgs): Command {
  return artis.command.execute('vendor.review.set', args)
}
```

A anotação de parâmetro de uma factory personalizada não restringe IDs de Command em string arbitrários em outros pontos de chamada. Não sobrescreva IDs internos. Commands personalizados são registrados em traces de diagnóstico por padrão; defina `recordable: false` para comandos técnicos internos. `cancelBatch()` apenas cancela a agregação do Histórico e não reverte comandos filhos já executados.

### Importação de Assets

Ao enviar um File local, passe `signal` para requisições de rede para que o cancelamento ou o descarte da instância possa abortar o I/O. Retorne uma URL persistente não vazia; não persista uma URL temporária com escopo de página como asset de negócio. A preparação de Effect pode retornar um arquivo substituto, dimensões e avisos. Inicie importações por meio de `asset.import` e aguarde a conclusão:

```ts
const command = artis.command.execute('asset.import', {
  kind: 'image',
  source: { type: 'file', file },
  select: true,
})
await command.completion
```

### Ciclo de Vida de State e Gizmo

As transições de State constroem o grafo completo de Gizmos de destino antes de confirmar os hooks de saída do State antigo e de entrada do novo State. Em caso de falha, o State antigo e os Gizmos permanecem utilizáveis. Defina `isolated = true` para dar às ferramentas de confirmação/cancelamento sua própria sessão de Histórico.

Use `GizmoTool` quando os Gizmos precisarem compartilhar instâncias, dependências de construção ou um grafo de ferramenta dinâmico. Prefira grafos de registro para extensões comuns porque são mais fáceis de compor, inspecionar e descarregar atomicamente. Se um Gizmo capturou um ponteiro, a destruição em tempo de execução do conjunto antigo é adiada até que a sequência de entrada seja concluída.

## Expor Commands de Extensão a um Agente

O registro no Artis e a autorização do agente são separados. Registre um comando executável e desfazível e então forneça a política por meio do `agentCommandMetadata` de `createArtisCanvasBridge`. Uma factory sozinha não concede permissão ao agente, e o código de produção do SDK não lê arquivos de Skill.

| Campo de metadados | Definição no host |
| --- | --- |
| `agentCallable` | Se o agente pode chamá-lo |
| `risk` / `requiresConfirmation` | Política de risco e confirmação que o modelo não pode enfraquecer |
| `changesDocument` | Se a execução modifica o documento |
| `argsSchema` | Validação de argumentos externos |
| `resolveTargetIds` | Todo alvo de leitura/escrita, incluindo referências aninhadas e pai/filho |

A descoberta e a execução fazem a interseção dos metadados com os comandos registrados e aplicam verificações de alvo, bloqueio, somente leitura e recursos. Use prefixos de negócio para nomes, mas não inferira permissões ou escritas a partir desses prefixos. Consulte [Canvas Bridge](../canvas-agent/) e o [exemplo do host](../developer-agent-integration/).
