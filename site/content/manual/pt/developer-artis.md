# Integrar o Artis Canvas

O Artis é executado no navegador e requer um contêiner montado com dimensões diferentes de zero. Este exemplo mostra o ciclo de vida mínimo: criar uma instância, carregar itens e descartá-la.

## Notas de Integração

- Crie a instância no cliente; em uma página SSR, aguarde até que o contêiner seja montado.
- Defina dimensões estáveis e diferentes de zero para o contêiner antes da construção.
- Chame `run()` uma vez por instância. Para substituir o documento inteiro, descarte a instância antiga e crie uma nova.
- Use Commands/Operations para gravações que podem ser desfeitas. Persista Schemas de negócio em vez de IDs de Player em tempo de execução.
- Chame `dispose()` e remova os listeners de eventos do host quando o componente for desmontado ou a rota mudar.

Para seleção de modo e entradas de execução, consulte a [API do Artis](../../api/artis/) e o [tópico de integração do SceneArtis](../developer-scene/).

## Instalação e Ambiente de Navegador

```bash
pnpm add @galacean/artis@alpha @galacean/effects-math@1.2.1
```

`@galacean/effects-math` é uma dependência peer; use a versão declarada pelo pacote. O Artis requer DOM do navegador, Canvas e WebGL. Em aplicações SSR, crie a instância após a montagem do contêiner no cliente. Defina dimensões estáveis e diferentes de zero para o contêiner:

```css
.artis-host {
  position: relative;
  width: 100%;
  height: 100%;
  min-width: 1px;
  min-height: 1px;
  overflow: hidden;
}
```

## Integração mínima

Assine os eventos necessários antes de `run()`. Chame `run()` uma vez por instância; ao substituir o documento inteiro, descarte a anterior e crie outra.

```ts
import { Artis, ArtisItemType } from '@galacean/artis'
import type { ItemSchema } from '@galacean/artis'

const items: ItemSchema[] = [{
  type: ArtisItemType.TEXT,
  id: 'title',
  name: 'Title',
  property: {
    position: [120, 80],
    width: 320,
    text: 'Hello Artis',
    fontSize: 48,
    fontFamily: 'sans-serif',
    lineHeight: 56,
    color: [0, 0, 0, 1],
  },
}]

export async function mountCanvas (container: HTMLElement): Promise<() => void> {
  const artis = new Artis(container, { enableHistory: true })
  const onReady = (): void => console.info('Artis ready')
  artis.on('artis.ready', onReady)
  try {
    await artis.run({ items })
  } catch (error) {
    artis.dispose()
    throw error
  }

  return () => {
    artis.off('artis.ready', onReady)
    artis.dispose()
  }
}
```

Descarte a instância se a inicialização falhar, bem como ao desmontar.

## Opções de Construção

Use `ArtisOptions` para o estado inicial da instância. Use o namespace relevante para alterações em tempo de execução.

| Campo | Padrão | Finalidade |
| --- | --- | --- |
| `background` | Não definido | Fundo `color`, `image`, `chess-board` ou `dot-board` |
| `enableHistory` | `true` | Registrar comandos que podem ser desfeitos |
| `maxHistoryLength` | `100` | Limite do histórico; deve ser um inteiro de pelo menos 1 |
| `states` / `defaultState` | `[]` / `move` | States adicionais e ID do State inicial |
| `preferences` | Padrões integrados | Preferências iniciais de página, item, régua, captura de tela, adaptação de tamanho e carregamento assíncrono |
| `gizmoConfigs` | `[]` | Substituições de Gizmo em nível de produto, mescladas na ordem do array |
| `perf` | `false` | Habilitar coleta de desempenho durante a construção; um monitor ainda é necessário para receber relatórios |
| `fallbackSize` | `[1024, 1024]` | Fallback para dimensões de recurso ausentes ou inválidas; ambos os valores devem ser números finitos positivos |
| `fontLoadMaxAttempts` | `3` | Número máximo de tentativas de carregamento de fonte, incluindo a primeira; mínimo é 1 |
| `editGotoPlaying` | `true` | Se o Renderer continua a reprodução após uma atualização de edição |
| `assetImportProvider` | Não definido | Capacidade de upload de arquivo do host e pré-processamento de Effect |
| `contextRecovery` | Não definido | Callbacks de perda e recuperação de contexto WebGL; defini-lo habilita a recuperação |

`preferences` são preferências do usuário final; `gizmoConfigs` são padrões de interação do produto. Eles não são intercambiáveis. Consulte [Configuração do Gizmo](../developer-gizmo-config/) e a [API do Artis](../../api/artis/).

## Gravações, Histórico e Persistência

Encaminhe alterações que devem entrar no Histórico por meio de `artis.command` ou de métodos `artis.operations` respaldados por Command, e aguarde o Command assíncrono `completion`:

```ts
const create = artis.command.execute('item.create', { schemas: [schema] })
await create.completion

const update = artis.command.execute('item.updateProperty', {
  itemId: 'title',
  property: { position: [160, 80] },
})
await update.completion

if (artis.history.canUndo()) artis.history.undo()
```

`artis.command.executePlan()` agrupa de dois a quatro comandos síncronos suportados em uma única transação que pode ser desfeita. O `commandId` de cada etapa determina a conclusão e a verificação de tipo para `args`. Use `AtomicCommandStep` para tipar um array de etapas e `getAtomicPlanCommands()` para encontrar os comandos suportados registrados na instância atual.

```ts
artis.command.executePlan([
  { commandId: 'transform.move', args: { itemIds: ['title'], deltaPosition: [24, 0] } },
  { commandId: 'item.setVisibility', args: { itemIds: ['label'], visible: true } },
])
```

Persista tanto `items`, obtido de `artis.item.getItemSchemas(undefined, true)`, quanto `ruler`, obtido de `artis.operations.rulerData`. Modificar diretamente objetos de baixo nível Elements, Items, Store ou Player não entra no Histórico e pode contornar a sincronização. `scene.datachange` pode disparar com frequência durante arrastos e atualizações assíncronas de recursos; aplique debounce, throttle ou persista por versão.

IDs de negócio podem diferir dos IDs de tempo de execução do Player. Persista apenas IDs de negócio estáveis e únicos. Namespaces comuns incluem `element`, `operations`, `item`, `command`, `history`, `selection`, `view`, `states`, `gizmos`, `preferences`, `keybinding` e `screenshot`. Consulte a [referência da API](../../api/artis/) para símbolos e tipos completos.

## Eventos, Erros e Recuperação

Inscreva-se em `artis.ready`, `scene.loaded` e eventos de negócio antes de chamar `run()`. Use `scene.datachange` para enfileirar a persistência e `artis.error` / `artis.warning` para diagnósticos do host. Consulte [Eventos e estado](../developer-events/) para payloads, timing e comportamento de recuperação.

Quando `contextRecovery` está configurado, o Artis lida com a perda e a recuperação do contexto WebGL. As gravações podem ser bloqueadas durante a recuperação. `recreate()` retorna uma nova instância; os listeners de negócio não migram da instância antiga, portanto substitua a referência e vincule-os novamente. Aguarde a conclusão dos comandos e do trabalho assíncrono de recursos antes da recriação.

## Recursos, Capturas de Tela e UMD

O host fornece `assetImportProvider` para importações locais de imagem, vídeo e Effect. Use `artis.screenshot.generateByItemIds()` para capturas de tela parciais. HTML Cards são rasterizados em seu tamanho atual antes de serem combinados com outros elementos.

Para implantações UMD, carregue o runtime do GE primeiro, depois os plugins em ordem de dependência e o Artis por último. `editor-gizmo` depende dos plugins de GUI, rich-text e multimídia. Consulte a [referência UMD do pacote](https://github.com/galacean/artis/blob/HEAD/packages/artis/README.md#load-the-umd-build-from-a-cdn) para nomes globais e um exemplo completo de script. Hospede os assets do CDN por conta própria em produção.

## Checklist de Integração

- O contêiner está montado e tem dimensões diferentes de zero antes da construção.
- Os IDs de item são únicos e estáveis; a persistência de negócio não armazena IDs de Player.
- As gravações passam por Commands/Operations; o trabalho assíncrono é aguardado.
- Eventos de dados de alta frequência são coalescidos.
- Os listeners do host são removidos e `dispose()` é chamado ao desmontar.
- As importações vêm da raiz do pacote `@galacean/artis`.

## O que um Produto Apenas com Canvas Ainda Precisa

O ciclo de vida acima não requer agente, daemon, credenciais de modelo ou serviço de colaboração do Studio. Adicione suas próprias ferramentas, persistência, assets e exportação conforme necessário.

Salve `items` e `ruler` em seu serviço e, ao reabrir, passe-os a uma nova instância por meio de `run({ items, ruler })` para restaurar os itens de negócio e os dados da régua. Um evento `scene.datachange` não prova que o backend salvou; trate throttling, requisições com falha e ordenação de versões, e exiba o estado de salvamento.

Use URLs de recursos estáveis. Capturas de tela não substituem schemas editáveis. Componha capacidades de exportação por tipo de elemento sem introduzir um modelo. Posteriormente, siga a [integração de agente](../developer-agent-integration/) para adicionar um Bridge sem reconstruir o shell do produto.
