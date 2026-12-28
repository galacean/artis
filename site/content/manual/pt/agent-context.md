# Contexto da tela e conversa

O Agent gera respostas ou propostas com base no contexto do projeto, da conversa e da tela fornecido pelo anfitrião. Explicar claramente o objetivo e incluir referências a arquivos ou elementos relevantes da tela ajuda o Agent a se concentrar na tarefa atual.

## Descreva o objetivo

Explique o que deseja modificar, qual é o resultado esperado e o que deve permanecer inalterado. Objetivos maiores podem ser divididos em etapas menores e verificáveis.

Uma solicitação fácil de revisar contém quatro itens:

1. **Objetivo**: o que você quer concluir nesta rodada.
2. **Objeto**: qual elemento ou região deve ser alterado.
3. **Restrições**: quais textos, imagens, posições ou estilos não devem mudar.
4. **Resultado**: como você quer que a composição final fique.

```text
目标：
对象：
约束：
期望结果：
```

Por exemplo, “Mova o título principal para cima da imagem principal e aumente o tamanho da fonte; mantenha a imagem e o fundo inalterados” é mais fácil de conferir do que “Deixe a composição mais bonita”.

## Forneça contexto

O Agent Studio permite anexar arquivos de imagem e referenciar elementos da tela atual. Um anfitrião integrado oferece apenas as entradas de contexto que tiver implementado. Selecione somente materiais relevantes para a tarefa; referências a elementos ajudam o Agent a localizar objetos, mas não concedem permissões adicionais.

No Agent Studio, selecione um elemento na tela e use a opção de adicioná-lo à conversa para exibi-lo como referência perto da caixa de entrada. Você também pode usar o botão de anexos, arrastar e soltar ou colar arquivos de imagem compatíveis com o produto atual. Antes de enviar, remova referências ou anexos irrelevantes.

Uma referência indica “qual objeto está sendo discutido”, mas não autoriza o Agent a modificá-lo. Anexos fornecem referências externas à tela atual; procure anexar apenas arquivos relevantes e confira as etiquetas de referência na caixa de entrada antes de enviar.

Se os objetos na área marcada se moverem ou trocarem de lugar, confira a seleção antes de enviar. A prévia fica com a mensagem e não entra nos arquivos do projeto.

## Indique onde fazer alterações

Escolha **Anotar** à esquerda. Clique para colocar um marcador ou arraste para desenhar um retângulo. Escreva a alteração e pressione Enter para adicionar a nota à conversa. Por exemplo, marque o título com “Pedalada à beira do lago” e o botão com “Fundo laranja”. Acrescente “Manter data e local” e envie as duas notas juntas.

Selecione o número ou a nota acima da caixa de texto para editar ou reposicionar. Ali também é possível excluir notas. Após trocar de ferramenta, escolha **Continuar a nota**. Esc cancela a edição e um segundo toque fecha a ferramenta. Os rascunhos ficam na conversa da aba atual mesmo se o envio falhar. Se recarregar a página antes da confirmação, ao tentar de novo o Artis verifica a tarefa anterior para evitar duplicação. Selecione novamente os anexos comuns. Cada mensagem aceita até 12 notas. A imagem numerada ocupa uma vaga de anexo. A exportação da tela omite as marcações.

O Artis captura a área visível no momento da marcação. Se você rolar a página entre o título e o botão, as duas vistas aparecem separadas na mesma imagem numerada. Inclua o nome do controle ou o texto original. Se a vista mudar ao recarregar, volte à posição inicial ou mova a nota. O Artis avisa quando só pode mostrar um esquema da posição. A imagem e as notas ficam no histórico.

Em uma página publicada do UI Design, selecione um título ou botão para testar cor, tamanho, negrito e alinhamento do texto. Mantenha **Ver original** pressionado para comparar. Adicionar a nota restaura a página e envia ao agente os valores originais e propostos. Nos slides, **Anotar** ao lado dos controles de navegação inclui o número da página e o caminho do arquivo.

## Conversar não é modificar a tela

O Agent pode responder a perguntas, discutir soluções ou apresentar propostas para a tela. Respostas comuns não alteram a tela automaticamente; propostas específicas são validadas pelo produto e executadas automaticamente ou submetidas à confirmação, conforme a política do anfitrião. No Agent Studio, propostas válidas que não exigem confirmação são executadas automaticamente.

![Protótipo de inscrição selecionado e controle Adicionar ao chat](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/HDVKQ7sNHYAAAAAAQTAAAAgADuimAQFr/original)

> Protótipo de inscrição selecionado e controle Adicionar ao chat

![Referência da tela e botão de remoção destacados em vermelho](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/TefzQpmeLEwAAAAAQFAAAAgADuimAQFr/original)

> Referência da tela e botão de remoção destacados em vermelho

Neste exemplo em inglês, o protótipo de inscrição está selecionado. A mesma ação permite referenciar um elemento de texto ou imagem selecionado.

Após o envio, acompanhe o estado da execução. É possível interromper uma tarefa em andamento; se a entrada não for enviada, verifique primeiro se o serviço local e o método de execução estão disponíveis. Respostas concluídas podem ser consultadas no histórico; ao trocar de conversa, as referências da conversa atual são limpas para não serem levadas por engano a outra criação.

Pressione Enter para enviar e Shift+Enter para inserir uma nova linha. Durante a execução, a área de entrada fica desabilitada e exibe um botão de parada; após interromper, confira a última mensagem e o estado da tela antes de decidir se deve reenviar, evitando executar a mesma tarefa duas vezes.

As informações e ferramentas disponíveis ao Agent dependem da configuração da integração do anfitrião. As entradas e operações do Agent Studio são descritas nesta seção; em outros anfitriões, elas são definidas pelo produto. Continue em [Revisão e aplicação de sugestões](../agent-proposals/) para conhecer as propostas de operação.
