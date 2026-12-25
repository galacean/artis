# Configurar Atalhos de Teclado do Artis

O Artis expõe `artis.keybinding`, que mapeia combinações de teclas para Commands ou handlers personalizados. Commands podem entrar no History. Handlers são adequados para ações que não são comandos, como desfazer/refazer e sair do modo de edição, ou ações que precisam de contexto de runtime.

## Atalhos Integrados

O perfil padrão é `default`. `Cmd` é independente de plataforma: corresponde a `metaKey` no macOS e a `ctrlKey` no Windows/Linux.

| Command | Atalho padrão | Ação |
| --- | --- | --- |
| `edit.undo` / `edit.redo` | `Cmd+Z` / `Cmd+Shift+Z` | Desfazer / refazer |
| `item.delete` | `Delete` | Excluir itens selecionados |
| `item.group` / `item.ungroup` | `Cmd+G` / `Cmd+Shift+G` | Agrupar / desagrupar |
| `align.left/right/top/bottom` | `Cmd+Shift+L/R/T/B` | Alinhar |
| `align.centerH` / `align.centerV` | `Cmd+Shift+E` / `Cmd+Shift+V` | Centralizar horizontalmente / verticalmente |
| `distribute.h` / `distribute.v` | `Cmd+Shift+H` / `Cmd+Shift+Alt+V` | Distribuir horizontalmente / verticalmente |
| `order.bringFront` / `order.sendBack` | `Cmd+Shift+]` / `Cmd+Shift+[` | Trazer para frente / enviar para trás |
| `order.forward` / `order.backward` | `Cmd+]` / `Cmd+[` | Avançar / recuar uma camada |
| `selection.all` | `Cmd+A` | Selecionar tudo |
| `state.exitToMove` | `Esc` | Sair do State atual para Move |
| `text.exit` | `Esc` durante a edição de texto | Sair da edição de texto |
| `viewport.zoomIn` / `zoomOut` | `Cmd+=` / `Cmd+-` | Aumentar / diminuir o zoom |
| `viewport.resetZoom` | `Cmd+0` | Redefinir o zoom |
| `viewport.fit` | `Cmd+Shift+0` | Ajustar o viewport |

`Esc` pode ser reutilizado em escopos mutuamente exclusivos: ele sai para Move fora da edição de texto e sai da edição de texto durante a edição. Quando um textarea/input está em foco, os bindings de `global` são ignorados e apenas os bindings de `editing` são permitidos.

## Registrar e Gerenciar Bindings

Registre um `commandId` ou um `handler`:

```ts
artis.keybinding.register({
  id: 'vendor.panRight',
  combo: { key: 'arrowright', alt: true },
  commandId: 'viewport.move',
  args: { deltaX: 16, deltaY: 0 },
})

artis.keybinding.register({
  id: 'vendor.save',
  combo: { key: 's', ctrl: true },
  handler: () => saveCurrentScene(),
  label: 'Save',
})

artis.keybinding.setKey('item.delete', { key: 'x', ctrl: true })
artis.keybinding.disable('item.delete')
artis.keybinding.enable('item.delete')
artis.keybinding.unregister('vendor.save')
```

Selecionar um comando integrado habilita o preenchimento automático e a verificação de tipos para seu `args`. Omita `args` quando o comando aceitar um objeto vazio. Use `KeyBindingSpec<'viewport.move'>` para preservar os tipos de parâmetro do comando ao declarar um binding separadamente.

Desregistrar um binding integrado o desabilita em vez de excluí-lo; bindings personalizados são removidos. `getAll()` lê os bindings do perfil ativo. `on()` assina registro, alterações de teclas, estado de habilitação e alterações de perfil e retorna uma função de cancelamento de assinatura.

## Conflitos e Perfis

- `register` / `setKey` lança `DuplicateComboError` quando outro ID usa a mesma combinação no mesmo escopo.
- Escopos diferentes podem reutilizar uma combinação para estados mutuamente exclusivos, como Escape.
- Não há substituição por `force`; desregistre ou altere o proprietário atual primeiro.
- Use `saveProfile(id)`, `switchProfile(id)` e `deleteProfile(id)` para perfis personalizados. O perfil `default` não pode ser excluído.

Substituições de teclas e estados desabilitados são armazenados no localStorage; o perfil ativo é armazenado separadamente. Ambientes sem localStorage, incluindo modo de privacidade ou SSR, recorrem ao armazenamento em memória. Handlers e IDs de comando não são persistidos; `pauseAll()` é apenas de runtime. `artis.keybinding` atualmente usa `LocalStorageKeyBindingStore` e não possui ponto de injeção público de armazenamento personalizado.

Os eventos de teclado vêm do `Control` de runtime. Um binding correspondente aceita o evento para que ele não seja também despachado para Gizmos; um evento sem correspondência segue o caminho original (por exemplo, espaço para pan).

Consulte a [referência da API do Artis](../../api/artis/) para os tipos completos de `KeyBindingStore` e de binding.
