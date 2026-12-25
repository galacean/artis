# Contratos de Dados, Arquitetura e Requisitos de Runtime

O Artis combina dados de negócio, Command/History, interações de canvas baseadas em State, projeção do Player e exportação de cena em uma única instância. O host é responsável pela UI, permissões, uploads e persistência de rede; o Artis mantém a consistência dentro de uma sessão de edição. States somente leitura e reprodução são restrições de interação, não autorização do lado do servidor.

## Fontes de Verdade do Artis e do SceneArtis

| Modo | Entrada inicial | Fonte de verdade da edição | Saída de persistência |
| --- | --- | --- | --- |
| `Artis` | `ArtisRunInput` | `items` / `ruler` | `artis.item.getItemSchemas(undefined, true)` + `artis.operations.rulerData` |
| `SceneArtis` | `JSONScene`, URL ou múltiplas fontes | `JSONScene` + `items` / `ruler` | `exportSnapshot()` |

O Artis é adequado para produtos que possuem um array de elementos. O SceneArtis é adequado para saídas de Effects reutilizadas, múltiplas cenas e variantes de tamanho. Ambos os modos usam Commands para manter o History e a sincronização de runtime; não mute diretamente JSONScene, Store e Player em conjunto.

## IDs e Limites de Escrita

O Artis possui IDs de Item de negócio, IDs de Item de runtime do Effects e Scene IDs. Seleção pública, eventos, argumentos de Command e APIs de item usam IDs de negócio; IDs do Player são mapeamentos de runtime e não devem ser persistidos. Scene IDs suportam `activeSceneId`, troca de cena e exportação por cena; índices de array são válidos apenas para o snapshot atual.

Encaminhe alterações que exigem undo, redo e persistência por meio de Commands:

```ts
const command = artis.command.execute('item.updateProperty', {
  itemId: 'title',
  property: { position: [280, 180] },
})
await command.completion
```

Escritas diretas em Store, Player ou propriedades de objeto não entram automaticamente no History. Aguarde `completion` antes de confirmar alterações assíncronas de recursos no servidor.

## Eventos e Persistência

- Use `scene.datachange` para disparar a persistência, mas aplique debounce, throttle ou mesclagem por versão, pois ele pode disparar com frequência durante arrastos e atualizações assíncronas de recursos.
- Use `item.propertychange` para atualização local do painel de propriedades e `selection.change` para a UI de seleção.
- `SceneArtis`: O payload de `scene.datachange` é `ArtisData`. Salve o estado de edição, incluindo réguas, com `exportSnapshot()` e restaure-o com `reproduce()`. `exportScene*()` exporta JSON de reprodução sem réguas.
- `exportScene*()` retorna uma cópia isolada; modificá-la não altera o Store interno.

## Limite de Canvas Compartilhado do Agent Studio

O Agent Studio usa um documento Yjs na camada de aplicação para sincronizar janelas do mesmo projeto, com a persistência tratada pelo daemon. Uma binding de navegador projeta itens compartilhados no Artis; viewport, seleção e caches de renderização permanecem locais. O undo rastreia alterações iniciadas na janela atual.

O daemon armazena documentos de canvas, versões e recibos de commit condicionais em `app.sqlite`. O banco de dados usa o schema 1 e registra a origem dos títulos de projeto e conversa. Use um `ARTIS_AGENT_DATA_DIR` separado para verificação de desenvolvimento; consulte a [referência do daemon](https://github.com/galacean/artis/blob/HEAD/apps/daemon/README.md) para detalhes de implantação e armazenamento.

Esta é uma integração do Agent Studio, não suporte automático a multiplayer no Artis ou no Canvas Bridge público. Hosts personalizados ainda implementam transporte, persistência, permissões e política de histórico. Os commits de proposta do Agent Studio verificam a versão salva e o hash de conteúdo; a mesclagem de edições manuais não contorna a validação de proposta.

## Ciclo de Vida e Limites do Sistema

A raiz de composição `BaseArtis` monta Item, Command, History, State, Gizmo, Selection, View, Preferences e recursos opcionais. O Effects Player é uma projeção de runtime. O SceneArtis sincroniza as edições de volta ao JSONScene após Commands e undo/redo. O descarte libera o Player, Gizmos, listeners de DOM, assinaturas e recursos de GPU; uma instância não pode ser reutilizada após `dispose()`.

Extensões de negócio devem depender das APIs da raiz do pacote, não de Store, Renderer, adaptadores do Player ou conexões internas. Consulte a [API do Artis](../../api/artis/) para tipos e membros públicos.

## Requisitos de Navegador e Recursos

O Artis requer ES modules modernos, DOM, Canvas e WebGL. Monte o contêiner com dimensões diferentes de zero antes da construção; reavalie o layout quando um contêiner oculto se tornar visível. Políticas ou drivers do navegador podem impedir a criação ou recuperação do contexto WebGL.

Imagens remotas, vídeo, fontes e recursos de JSONScene devem atender aos requisitos de CORS e MIME do navegador. O host deve tratar timeouts de recursos, fallbacks, recuperação de perda de contexto, pressão de memória e descarte. O Browserslist do repositório é uma linha de base estática de lint, não uma garantia de compatibilidade. Valide navegadores, dispositivos, DPR, condições de rede e recuperação de WebGL reais antes do lançamento.

## Limites de Dados do Agent e da Aplicação

Snapshots públicos do Canvas, propostas e resultados são contratos de transporte seguros para JSON, não um banco de dados completo do projeto. Snapshots podem ser truncados e não são backups sem perdas; persista o trabalho por meio de seu contrato de dados de negócio.

Revisão do Bridge, versão do canvas compartilhado, versão de brief/interação e revisão de artefato protegem limites diferentes. Trate concorrência e persistência separadamente. Consulte [arquitetura](../developer-ai-native-architecture/) e [fluxo de dados do Studio](../developer-studio-integration/).
