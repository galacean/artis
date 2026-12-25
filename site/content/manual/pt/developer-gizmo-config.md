# Configurar Aparência e Interação do Gizmo

GizmoConfig configura largura de linha, cor, pincéis, máscaras, incrementos de zoom e alças por uma API de configuração separada de `preferences`. As definições, os valores padrão e os tipos integrados seguem as exportações 2D de `@galacean/effects-plugin-editor-gizmo` e a [Artis API](../../api/artis/).

## Padrões em Tempo de Construção

Use `gizmoConfig(definition, partial)` para combinar uma definição com uma substituição:

```ts
import { Artis, gizmoConfig, maskConfig, viewportNavigationConfig } from '@galacean/artis'

const artis = new Artis(container, {
  gizmoConfigs: [
    gizmoConfig(maskConfig, { brushSize: 30 }),
    gizmoConfig(viewportNavigationConfig, { zoomStep: 0.05 }),
  ],
})
```

As substituições reutilizam a semântica de merge de `ConfigManager.set`: apenas os campos presentes no valor parcial são substituídos; os demais campos mantêm seus padrões. Múltiplas substituições para um mesmo token são mescladas na ordem do array. As substituições em tempo de construção são uma linha de base padrão do produto, não um bloqueio.

`preferences` e `gizmoConfigs` são separados: o primeiro armazena preferências do usuário final; o segundo define padrões de interação e visuais do produto. Na inicialização, `enabled` e `linesVisible` da régua são definidos por `preferences.ruler`.

## Leitura e Atualização em Tempo de Execução

```ts
const configs = artis.gizmoManager.configs
const current = configs.get(maskConfig)
configs.set(maskConfig, { brushSize: current.brushSize + 4 })

const off = configs.onChange(maskConfig, change => {
  console.log(change.partial, change.previous, change.current)
})

configs.reset(maskConfig)
off()
```

| API | Comportamento |
| --- | --- |
| `get(definition)` | Inicializa os padrões na primeira leitura e retorna uma cópia congelada e somente leitura |
| `set(definition, partial)` | Faz merge superficial do parcial; não emite evento quando os valores não mudam |
| `reset(definition)` | Restaura os padrões da definição |
| `onChange(definition, listener)` | Assina um token e retorna uma função de cancelamento de assinatura |

Não modifique o objeto retornado por `get()` nem seus valores aninhados. As configurações internas usam principalmente TypeScript para verificação de campos; validação adicional em tempo de execução é executada apenas quando uma definição declara `validate`.

## Famílias de Configuração Internas

Tokens internos mais usados:

| Finalidade | Configuração |
| --- | --- |
| Zoom com roda e pan | `viewportNavigationConfig` |
| Exibição da régua, interação e encaixe das guias | `rulerConfig` |
| Limites do viewport, máscara externa e área segura | `viewportOverlayConfig` |
| Pré-seleção, seleção de região e pré-visualização de vídeo | `selectionPreviewConfig` |
| Guias de encaixe para mover/redimensionar | `selectionSnapConfig` |
| Wireframe de transformação, handles, rótulos e ícones de item | `resizeSelectionConfig` |
| Grades de recorte e expansão de imagem | `imageCutConfig`, `imageExpandConfig` |
| Máscara de brush | `maskConfig` |
| Caixa de edição de texto do Sprite preciso | `spriteTextEditConfig` |
| Ícones de feedback de vídeo/gerador | `iconConfig` |
| Wireframe de criação de item | `itemCreateConfig` |
| Shader de carregamento | `loadingConfig` |
| Edição de item filho de Effects | `effectsEditModeConfig` |

Use os tipos de configuração na [Artis API](../../api/artis/) para obter os campos, padrões e tipos exatos, em vez de manter uma segunda tabela completa de campos no manual.

## Diferença do SceneArtis

Após a construção, o SceneArtis força `viewportOverlayConfig.outerMaskEnabled` para `false`. Uma substituição em tempo de construção para este campo não persiste. Se o produto exigir uma máscara externa, defina-a por meio do ConfigManager em tempo de execução após criar a instância.

## Configurações Personalizadas

Gizmos personalizados podem definir um token com prefixo de negócio usando `defineConfig` e adicioná-lo a `ArtisOptions.gizmoConfigs`. Definições diferentes com o mesmo ID entram em conflito. As cores dos Gizmos integrados usam o formato `0xRRGGBBAA` (por exemplo, azul opaco `0x3B82F6FF`). Os dois últimos dígitos representam o alfa: `00` é totalmente transparente e `FF` é opaco. Para preenchimentos semitransparentes, especifique o alfa no valor da cor; os campos separados de configuração de alfa não são mais usados. Valide larguras de linha, distâncias de hit e tamanhos de handle em diferentes níveis de DPR e zoom.

Consulte [Extensions](../developer-extensions/) para orientações sobre o ciclo de vida de Gizmos e States personalizados.
