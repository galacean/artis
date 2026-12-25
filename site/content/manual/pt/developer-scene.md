# Integrar cenas do SceneArtis

Use `SceneArtis` quando a entrada for um Galacean Effects `JSONScene`, ou quando uma instância precisar alternar cenas, gerenciar variantes de viewport ou controlar a reprodução no nível da cena. Para `ItemSchema[]` de propriedade do negócio, use a [integração com o Artis Canvas](../developer-artis/).

## Integração mínima

```ts
import { SceneArtis } from '@galacean/artis'
import type { SceneArtisRunInput, spec } from '@galacean/artis'

export async function mountScene (
  container: HTMLElement,
  scene: spec.JSONScene,
): Promise<() => void> {
  const artis = new SceneArtis(container)
  const input: SceneArtisRunInput = {
    sources: [{ url: scene, views: [{ viewSize: [1080, 1920] }] }],
  }
  try {
    await artis.run(input)
  } catch (error) {
    artis.dispose()
    throw error
  }
  return () => artis.dispose()
}
```

O contêiner deve estar montado e ter dimensões diferentes de zero. URLs remotas são buscadas pelo navegador e devem permitir CORS. Passe um objeto JSONScene já carregado para evitar uma segunda requisição.

## Entradas e variantes de viewport

`run()` aceita uma ou mais fontes:

```ts
type SceneArtisRunInput = {
  sources: SceneSourceInput[]
  activeSceneId?: string
  typeTable?: ArtisItemTypeTable
  showStandardProduct?: boolean
}

type SceneSourceInput = {
  url: spec.JSONScene | string
  ruler?: Partial<RulerSceneData>
  views?: SceneView[]
}
```

Cada fonte cria uma cena original. Cada entrada `views` adiciona uma variante de tamanho, de modo que uma fonte produz `1 + views.length` cenas. `activeSceneId` assume como padrão a primeira cena. Use `typeTable` para resolver ambiguidade de tipo para Generator, Card, Effects e itens semelhantes. `showStandardProduct` pode marcar a primeira cena original como somente leitura.

| Campo `SceneView` | Descrição |
| --- | --- |
| `viewSize` | Dimensões do canvas `[width, height]` |
| `safeArea` | Inserções `[top, bottom, left, right]` |
| `direction` | Direção de adaptação de tamanho, `x` ou `y` |
| `tick` | Tempo de amostra passado para `gotoAndStop` após a construção |
| `ruler` | Régua desta visualização; vazia por padrão, sem herdar as guias da cena original |

O reflow do SizeAdapt é controlado por `preferences.sizeAdapt.enabled`, não por uma opção `run()`.

## Reprodução, alternância e edição

| API | Finalidade |
| --- | --- |
| `activeScene` / `exportSnapshot().entries` | Ler cópias isoladas da cena ativa ou da lista de cenas |
| `switchScene(sceneId)` | Enfileirar uma troca de cena e incluí-la em desfazer/refazer |
| `play(time?)` / `stop(time?)` / `seek(time)` | Reproduzir, parar ou buscar na cena |
| `setPlaying(playing)` | Definir a reprodução; chame `seek()` primeiro quando um tempo for necessário |
| `setSafeAreaEnabled(enabled)` | Mostrar ou ocultar a área segura |
| `exportScene*()` | Exportar dados JSONScene clonados da cena atual, selecionada ou de todas |
| `recreate()` / `reproduce(input)` | Reconstruir a partir do estado atual ou de um snapshot capturado |

`switchScene()` retorna `Promise<SceneSwitchResult>`; aguarde a conclusão e verifique `result.ok`. As trocas de cena são enfileiradas internamente. Não chame `run()` e `reproduce()` simultaneamente.

Use `command.execute()` ou `operations` para editar dados em vez de escrever em Store ou no Player em tempo de execução. O SceneArtis sincroniza as edições de Item de volta para o JSONScene, incluindo desfazer/refazer.

## Persistência, recuperação e descarte

O payload de `scene.datachange` é `ArtisData`. Salve o estado de edição, incluindo réguas, com `exportSnapshot()` e restaure-o com `reproduce()`. `exportScene*()` exporta JSON de reprodução sem réguas. Aplique debounce, mesclagem ou controle de versões aos salvamentos frequentes.

```ts
const onDataChange = (): void => queuePersist(artis.exportSnapshot())
artis.on('scene.datachange', onDataChange)
```

Inscreva-se em `scene.loaded`, `artis.ready`, `artis.error` e `renderer.contextlost` antes de `run()`. Chame `dispose()` e remova os listeners do host após erros de inicialização ou ao desmontar. Marcadores de reprodução e de somente leitura não substituem a autorização do host.

## Checklist de integração

- `sources`: Forneça pelo menos uma fonte; permita CORS para ativos remotos ou passe um objeto já analisado.
- A ordem de `safeArea` é `[top, bottom, left, right]`.
- Edite por meio de Commands/Operations e persista com `exportSnapshot()`.
- Não execute `run()` e `reproduce()` simultaneamente; descarte ao desmontar.

Consulte a [referência da API do Artis](../../api/artis/) para os tipos completos.
