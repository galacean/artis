# Integrar a UI do Editor de Elementos

`@galacean/design-system-ui` fornece formulários React e pré-visualizações HTML. `@galacean/design-system/element-editor` fornece esquemas independentes de framework, vinculações de campos e transações de edição. O host é responsável pelo escopo de seleção, histórico global, permissões e persistência do documento.

## Selecionar Elementos de Negócio

Defina campos editáveis e escopo de seleção com `ElementEditorSchema`; não é necessário alterar o painel integrado do pacote. Exemplo para elementos SVG:

```tsx
import { useEffect, useState } from 'react'
import { SchemaElementEditor } from '@galacean/design-system-ui'
import type { ElementEditorSchema } from '@galacean/design-system/element-editor'
import type { Artis } from '@galacean/artis'

const schema: ElementEditorSchema = {
  id: 'my-svg-editor',
  selection: { namespace: 'svg', excludeSelector: 'defs, clipPath, mask, symbol, metadata' },
  sections: [{ title: 'Appearance', fields: [
    { key: 'fill', label: 'Fill', control: 'color', binding: { kind: 'style', property: 'fill' } },
    { key: 'strokeWidth', label: 'Stroke width', control: 'number', min: 0,
      binding: { kind: 'attribute', name: 'stroke-width' } },
  ] }],
}

export function SvgEditor ({ artis, cardId }: { artis: Artis; cardId: string }) {
  const [element, setElement] = useState<Element | null>(null)
  useEffect(() => {
    const targeting = artis.htmlCard.elementTargeting
    const off = targeting.on('selectionchange', selection => setElement(selection?.element ?? null))
    const entered = targeting.enter(cardId, { ...schema.selection, selectableRoot: 'body' })
    if (!entered) off()
    return () => { off(); if (entered) targeting.exit() }
  }, [artis, cardId])
  return <SchemaElementEditor schema={schema} element={element} />
}
```

As regras de seleção aplicam-se de forma consistente a cliques/hover no iframe, hit testing do host, `select()` programático e validação de mensagens retornadas. Atualizar as regras de um cartão recria a sua sessão de seleção. Atribua namespaces explícitos aos fluxos de negócio HTML e SVG e inclua seletores de inclusão/exclusão.

## Campos e Vinculações

Os campos podem declarar `key`, `label`, `control` e `binding`, além de `options`, `min/max/step`, `defaultValue`, `validate` e `visibleWhen`.

| Vinculação | Comportamento |
| --- | --- |
| `{ kind: 'style', property }` | Lê/escreve CSS autorado ou computado; pode recorrer ao CSS inline quando o Tailwind não consegue expressar um valor |
| `{ kind: 'attribute', name }` | Lê/escreve o atributo exato e preserva maiúsculas/minúsculas; `null` ou uma string vazia remove-o |
| `{ kind: 'text' }` | Edita texto folha; rejeita escritas quando existem elementos filhos para preservar a estrutura |
| `{ kind: 'handler', name }` | Delega a um `ElementEditorFieldHandler` registado no host |

Use `number` para valores sem unidade e `length` para comprimentos CSS. Um campo `length` pode definir unidades, predefinições e um valor predefinido personalizado; palavras-chave como `auto` são predefinições, não unidades. Preserve `calc()`, `var()` e valores que não possam ser analisados com segurança em vez de os sobrescrever silenciosamente.

Mostre uma sugestão de Token apenas para uma correspondência exata. Escreva um Token, valor fixo ou valor desanexado apenas após uma escolha explícita do utilizador. Passe a intenção de edição, como `tailwindClassToken` e `detachToken`, através da transação; não envie apenas o valor CSS final.

## Histórico e Persistência

`SchemaElementEditor` fornece, por predefinição, desfazer, refazer e reiniciar locais. Para histórico à escala do host, passe `onMutation(mutation)` e deixe o host chamar `undo/redo`; defina `showActions={false}` para ocultar os controlos locais. Não registe uma nova entrada de histórico quando `changed` for falso.

Para fluxos simples, passe um `schema` e `element`. Para preservar uma sessão entre alterações de seleção ou desmontagens do painel, deixe o host criar e colocar em cache `createElementEditorSession()`; não crie uma nova sessão em cada renderização. Mantenha o esquema estável durante uma sessão e altere `schema.id` / `sessionKey` explicitamente quando os campos ou as regras de seleção mudarem.

A persistência pertence ao host. Para documentos HTML, serialize o documento canónico completo em vez de guardar apenas os valores do formulário, o que perderia a árvore SVG/DOM. Inclua as operações de desfazer/refazer devolvidas pelo carregamento assíncrono de fontes na transação do host.

## Controlos Personalizados e Fontes

Registe `ElementEditorFieldHandler` para campos complexos. Os controlos personalizados usam `renderField()` e chamam `onInteractionEnd()` após arrastar/entrada contínuos para fechar o grupo de histórico.

Em `HtmlElementQuickEditPanel`, `renderField` substitui o controle de uma linha de estilo normal e `getFieldOptions` configura o texto de exemplo, o estado só de leitura da opacidade em linha e o callback de cancelamento. Em `ElementEditorFieldControl`, `dropdown` ativa uma lista suspensa em campos de seleção e `opacityInputReadOnly` torna só de leitura a entrada de opacidade em linha de um campo de cor.

As escolhas de fontes provêm das bibliotecas de fontes do host e das fontes do sistema. Use `prepareElementFont()` com o `resolveStylesheets` do host para carregar fontes web. Aplique estilos apenas após o carregamento bem-sucedido; em caso de falha, remova as folhas de estilo recém-adicionadas e preserve o valor original. O host configura URLs de fontes, proxies e persistência; o SDK não incorpora domínios de negócio.

## Lista de Verificação de Integração

- Os escopos de seleção HTML/SVG estão isolados e a seleção por ponteiro corresponde ao `select()` programático.
- Abrir o formulário, ler os valores predefinidos e alternar elementos não escreve no DOM.
- Edições, transações em lote, desfazer/refazer e reiniciar restauram valores e vinculações de Token.
- Atributos não relacionados são preservados e as escritas de texto não podem substituir elementos com filhos.
- Após guardar e reabrir o documento completo, a árvore de nós, os atributos e os estilos permanecem intactos.
