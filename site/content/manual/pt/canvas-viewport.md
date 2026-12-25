# Viewport, Histórico e Atalhos

Os controles do viewport alteram a forma como você vê a tela; eles não alteram diretamente os itens. O histórico de edição permite desfazer ou refazer alterações registradas pelo produto.

## Pan e Zoom

Use os controles de zoom para ampliar ou reduzir a tela e o pan para visualizar outra área. **Ajustar à tela** mostra a composição geral; **Focar seleção** traz os itens selecionados para a visualização. No Agent Studio, o menu de zoom superior oferece 50%, 100%, 150% e 200%, e os botões de mais/menos ajustam o zoom em 5%. Os hosts integrados posicionam esses controles de acordo com sua própria interface. O zoom altera o viewport, não as dimensões dos itens; o pan move a área visualizada.

Se você não conseguir encontrar um item, use **Ajustar à tela** primeiro. Para inspecionar apenas a seleção atual, escolha **Focar seleção**. Redefinir o zoom não move nem exclui itens.

## Desfazer e Refazer

Desfazer e refazer revertem ou restauram comandos registrados no histórico de edição. No Agent Studio, tarefas geradas e carregamento de recursos externos não são registrados como comandos únicos desfazíveis da tela. Os hosts integrados definem seu próprio escopo de histórico. Verifique a tela antes de desfazer repetidamente para evitar reverter alterações não relacionadas.

No Agent Studio, use os botões de desfazer/refazer superiores ou seus atalhos. Aplicar uma proposta do agente altera a tela. Se o resultado não for o esperado, inspecione a tela e desfaça a operação relevante antes de solicitar outra alteração.

Para janelas em colaboração no mesmo projeto, o desfazer rastreia alterações iniciadas na janela atual. Edições de outra janela não entram diretamente na sua pilha de desfazer; o resultado do desfazer é sincronizado com a tela compartilhada. Seleção, pan e zoom permanecem locais. Consulte [Colaboração na Tela Entre Janelas](../studio-collaboration/).

## Atalhos

Os atalhos fazem parte da interação com a tela do Artis. Os padrões comuns incluem:

| Ação | macOS | Windows |
| --- | --- | --- |
| Desfazer | Cmd+Z | Ctrl+Z |
| Refazer | Cmd+Shift+Z | Ctrl+Shift+Z |
| Excluir seleção | Delete | Delete |
| Agrupar / desagrupar | Cmd+G / Cmd+Shift+G | Ctrl+G / Ctrl+Shift+G |
| Selecionar tudo | Cmd+A | Ctrl+A |
| Aumentar / diminuir zoom | Cmd+= / Cmd+- | Ctrl+= / Ctrl+- |
| Redefinir zoom | Cmd+0 | Ctrl+0 |
| Ajustar viewport | Cmd+Shift+0 | Ctrl+Shift+0 |
| Sair do estado de edição atual | Esc | Esc |

O Agent Studio usa `Cmd` no macOS e `Ctrl` no Windows. Os hosts integrados podem alterar ou desativar os padrões; siga os atalhos exibidos pelo produto.

No Agent Studio, `V` seleciona a ferramenta Selecionar, `H` seleciona a ferramenta Mão e `Esc` sai do estado de edição atual. Quando um campo de entrada está em foco, seus atalhos de edição de texto têm precedência. Os hosts integrados exibem atalhos remapeados na interface.

## Proteções de Edição

Verifique a seleção antes de excluir ou fazer alterações em massa. O Agent Studio bloqueia os controles de edição na janela atual enquanto aplica operações na tela; aguarde a conclusão e inspecione o resultado antes de continuar. Os hosts integrados definem seu próprio comportamento de bloqueio.
