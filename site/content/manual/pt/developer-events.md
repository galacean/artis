# Eventos do Artis e integração com o host

Os eventos de nível superior do Artis seguem a convenção de nomenclatura `<domain>.<action>`. `BaseArtisEvents` é compartilhado entre Artis e SceneArtis; o Artis regular também expõe eventos de State de edição. Consulte a [API do Artis](../../api/artis/) para os tipos completos de payload.

## Inscrever-se e limpar

Inscreva-se antes de `run()` ao observar a inicialização ou o carregamento. Passe a mesma referência de função para `on()` e `off()`. Ao desmontar, remova os listeners do host antes de chamar `dispose()`. A instância limpa suas próprias inscrições; o host também deve limpar closures, timers e filas de persistência.

```ts
import type { Artis, ArtisEvents } from '@galacean/artis'

export function bindEditorEvents (artis: Artis): () => void {
  const onSelection = (ids: ArtisEvents['selection.change'][0]): void => {
    updateSelectionPanel(ids)
  }
  const onReady = (): void => hideEditorLoading()

  artis.on('selection.change', onSelection)
  artis.on('artis.ready', onReady)
  return () => {
    artis.off('selection.change', onSelection)
    artis.off('artis.ready', onReady)
  }
}
```

`artis.init` é disparado de forma síncrona durante a construção, antes de os chamadores normalmente receberem a instância. Use `artis.ready` para a inicialização da aplicação.

## Persistência e UI local

`scene.datachange` é disparado após a sincronização de comandos, atualizações assíncronas de recursos e desfazer/refazer. Pode ser disparado com frequência durante o arraste. O evento fornece `ArtisData`. Consulte o [guia de dados](../developer-data/) para salvar o estado de edição.

Aplique debounce, throttle ou gravação por versão em vez de emitir uma requisição de rede para cada evento. Separe as atualizações de UI local da persistência completa: use `item.propertychange` para painéis de propriedades, `selection.change` / `selection.preselectchange` para seleção e hover, e `view.transform` para zoom e translação.

## Histórico, erros e recuperação de WebGL

`history.change` reporta execução, desfazer, refazer e outras alterações de histórico. Os payloads de `item.dragstart`, `item.drag` e `item.dragend` são strings de tipo de interação, não IDs de Item; consulte as APIs de seleção para os elementos selecionados.

`artis.error` representa uma falha real e inclui um snapshot de diagnóstico. `artis.warning` significa que o runtime degradou e continuou; não os trate como a mesma política de erro. `renderer.contextlost` e `renderer.contextrestored` reportam a recuperação de WebGL; o evento de restauração pode incluir falhas de sincronização. Quando a opção de construtor `contextRecovery` está habilitada, seus callbacks são adequados para orquestração de recuperação, enquanto os eventos de renderizador de nível superior são adequados para atualizações de UI.

| Evento | Payload | Finalidade |
| --- | --- | --- |
| `artis.ready` | Nenhum | A instância está pronta para interação. O evento é disparado antes de a promessa de `run()` ser resolvida. |
| `scene.loaded` | Nenhum | Cena do Player carregada; pode ser disparado repetidamente quando o SceneArtis troca de cena |
| `scene.datachange` | `ArtisData` | Dados editados alterados |
| `selection.change` | `string[]` | IDs de elementos de negócio selecionados |
| `selection.preselectchange` | `string \| undefined` | Pré-seleção de hover alterada |
| `item.propertychange` | `{ id, propertyKeys }` | Item e campos alterados |
| `history.change` | `HistoryOperation` | Estado do histórico alterado |
| `renderer.contextlost` | Nenhum | Contexto WebGL perdido |
| `renderer.contextrestored` | `{ syncFailures: string[] }` | Recuperação de contexto e resultado da sincronização |
| `artis.error` / `artis.warning` | Dados de diagnóstico | Trate falhas e problemas recuperáveis separadamente |
| `font.loadfailed` | `FontLoadFailedEventInfo` | Recuperação após todas as tentativas de carregamento de fonte falharem |

`item.errorCreate` aplica-se apenas a falhas de recursos durante a criação de itens. O estado de erro é definido e o carregamento permanece ativo quando ele é disparado. O estado de erro existe apenas em runtime e não é salvo no Schema; o texto de erro personalizado é salvo. Antes de aplicar um fallback de fonte, verifique se o item ainda existe e se os valores da fonte não foram alterados. Use o mesmo comando para que um fallback tardio não possa sobrescrever uma edição posterior do usuário.

`item.errorCreate` e `font.loadfailed` podem incluir status HTTP opcional e URLs de recursos. Os comandos também expõem `failure` / `failures` (`CommandFailureInfo`) com estágio, classificação, item e contexto da requisição. Falhas comuns de mídia não rejeitam necessariamente `completion`; inspecione os diagnósticos antes de persistir ou reportar sucesso. Consulte [Solução de problemas de falha de recursos](../developer-troubleshooting/).

## Eventos exclusivos do Artis

O Artis regular também expõe eventos de State e de edição de imagem:

| Evento | Payload | Finalidade |
| --- | --- | --- |
| `state.change` | `previousState, currentState, source` | State de edição alterado |
| `image-cut.change` | `{ box: Box2 }` | Limites em pixels do recorte de imagem alterados |
| `image-expand.change` | `{ box: Box2 }` | Limites em pixels da expansão de imagem alterados |

`source` é o contexto do host passado para `states.activate/push/pop`. O State inicial é ativado durante a construção, portanto consumidores externos normalmente recebem apenas transições posteriores.

O SceneArtis não encaminha esses eventos de State de nível superior. Inscreva-se no `StateManager` público apenas ao implementar extensões avançadas de State/Gizmo:

```ts
artis.states.on('stateChange', onStateChange)
return () => artis.states.off('stateChange', onStateChange)
```

Reprodução, parada e troca de cena somente leitura também podem disparar eventos do StateManager. Consulte a [API do Artis](../../api/artis/) para a forma completa do evento.

## Recuperar de falha de carregamento de fonte

`fontLoadMaxAttempts` tem como padrão três tentativas, incluindo a primeira requisição. `font.loadfailed` é disparado apenas após todas as tentativas falharem. Após resolver uma URL de fallback, execute o mesmo comando de fonte e aguarde seu `completion`:

```ts
artis.on('font.loadfailed', async info => {
  const item = artis.item.getArtisItem(info.itemId)
  if (item?.type !== ArtisItemType.TEXT ||
      item.property.fontFamily !== info.fontFamily ||
      item.property.fontUrl !== info.fontUrl) return

  const fontUrl = await resolveFallbackFont(info)
  const current = artis.item.getArtisItem(info.itemId)
  if (current?.type !== ArtisItemType.TEXT ||
      current.property.fontFamily !== info.fontFamily ||
      current.property.fontUrl !== info.fontUrl) return

  const command = artis.command.execute('item.setFontFamily', {
    itemId: info.itemId,
    fontFamily: info.fontFamily,
    fontUrl,
  })
  await command.completion
})
```

Verifique novamente o item e os valores da fonte antes de aplicar um fallback assíncrono, para que uma resposta tardia não possa sobrescrever uma edição posterior. Não revogue uma URL `blob:` enquanto desfazer/refazer ainda puder referenciá-la.

## Eventos em outros objetos

Estes não são eventos de nível superior do Artis:

- Eventos de progresso e conclusão em `artis.operations.exporter`.
- `stateChange`, `transitionError` do StateManager e eventos de registro em `artis.states`.
- Callbacks `activate/deactivate` de um `PluginSystem` personalizado.
- Eventos nativos de DOM, do Effects Player e de Gizmo personalizados.

## Diferenças entre Artis e SceneArtis

O Artis regular encaminha `state.change`, `image-cut.change` e `image-expand.change`. O SceneArtis não encaminha esses eventos de nível superior; extensões avançadas de State/Gizmo podem inscrever-se em `sceneArtis.states`. Prefira os namespaces públicos e os eventos compartilhados para reprodução, carregamento de cena e alterações de dados.

Consulte [Extensões e interações](../developer-extensions/) para atalhos de teclado e integração de State/Command, e a [API do Artis](../../api/artis/) para os tipos completos de eventos.

## Conectar eventos ao contexto do Agent

Eventos do canvas disparam o contexto do host e as filas de salvamento; o Bridge `subscribe()` fornece alterações normalizadas. Leia um snapshot atualizado antes de uma tarefa e processe seu recibo depois. Eventos de seleção/visualização não estabelecem salvamento, e cada evento não deve iniciar uma nova tarefa de modelo.

Ao desmontar, cancele requisições do host em andamento, cancele as inscrições, descarte o Bridge e, em seguida, descarte o Artis. Reassocie após a reconstrução e impeça que respostas antigas cheguem ao novo canvas. Consulte [integração com o agent](../developer-agent-integration/).
