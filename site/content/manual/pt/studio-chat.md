# Conversa e contexto do Agent

No espaço de trabalho do projeto, descreva o objetivo criativo na conversa. O Agent pode usar o contexto do projeto e da tela fornecido pelo produto para responder ou sugerir operações na tela.

## Enviar uma tarefa

Descreva a tarefa desejada na caixa de entrada e envie. Acompanhe as mensagens e o estado durante a execução; use a ação de parar para interromper a execução atual. Perguntas e respostas comuns não modificam a tela automaticamente.

[Plugins](../studio-plugins/) podem adicionar modos à página inicial e ao chat do projeto. Ao alternar entre modos, as opções pendentes são mantidas. Após o envio, o modo usado volta aos valores padrão.

No Agent Studio, Enter envia e Shift+Enter insere uma nova linha. Durante a execução, a caixa de entrada fica temporariamente desabilitada e o botão de envio se transforma no botão de parada. Ao terminar, confira a resposta, a atividade da tarefa e o estado da tela e do trabalho; uma mensagem de “concluído” na conversa não substitui o salvamento do resultado.

Se a resposta incluir ações sugeridas clicáveis, selecionar uma delas a envia como tarefa seguinte; se aparecer um cartão de perguntas, preencha os campos obrigatórios antes de enviar. Antes de trocar de Agent ou de serviço de modelo, confirme que a tarefa atual terminou.

## Anexos e referências a elementos da tela

Use as opções da interface para adicionar arquivos ou referenciar elementos relevantes da tela como contexto. Referências ajudam o Agent a se concentrar no objeto; antes de enviar, confira se anexos e referências correspondem à tarefa atual.

O ícone de clipe permite escolher arquivos em geral; também é possível arrastar arquivos ou colar imagens. Cada envio aceita até 8 anexos, de no máximo 100 MiB cada. Após adicionar, são exibidos o nome do arquivo ou uma miniatura, e é possível removê-los antes do envio. Anexos da conversa não criam cartões na tela automaticamente. Um cartão de arquivo da tela adicionado à conversa acompanha a mensagem; ao trocar de conversa, as referências são limpas.

Para ler PDF, planilhas e outros arquivos, escolha um Agent com suporte à leitura de arquivos. Um Agent sem esse suporte só pode receber imagens compatíveis e até 64 KiB de texto no total; se houver aviso de que não consegue ler o arquivo, troque de Agent ou cole o texto relevante. O arquivo original permanece no projeto. A capacidade de pré-visualizar um arquivo na tela não garante que o Agent selecionado consiga lê-lo.

## Idioma da conversa

Por padrão, novas tarefas usam o idioma de exibição em “Configurações → Geral” para explicações, resumos e perguntas interativas. Você pode solicitar outro idioma para a conversa ou definir separadamente o idioma do trabalho. Alterar o idioma da interface não traduz mensagens existentes nem trabalhos salvos; após a alteração, formulários interativos enviados continuam a conversa no idioma de exibição atual.

## Histórico e interrupções da conversa

Um projeto pode conter várias conversas; use o histórico para alternar entre elas ou continuar uma conversa existente. Em caso de interrupção da conexão, reconecte conforme as instruções e confira as mensagens recentes e o estado atual antes de reenviar a mesma tarefa.

Enquanto o Agent aguarda o resultado de um comando ou uma proposta está sendo validada ou aplicada, o Agent Studio impede a troca de projeto e de conversa. Após interromper a execução, verifique se alguma operação já foi concluída antes de continuar ou reenviar.

Se o Agent retornar uma proposta para a tela, continue em [Revisão e aplicação de sugestões](../agent-proposals/); para perguntas estruturadas ou cartões interativos, forneça as informações solicitadas pela interface.

## Da discussão à execução

O Agent geral é adequado para consultoria, alterações na tela e necessidades de mídia. “Design de UI” oferece preferências de resultado, dispositivo e especificação; após escolhê-las, ainda é possível cumprimentar e discutir. O fluxo de design só começa quando você solicita claramente a criação ou alteração de uma página. Uma prévia aparece na tela quando há um rascunho real, e uma opção de recuperação é oferecida quando há progresso de design que pode ser continuado. Para discutir primeiro, você também pode dizer “apenas apresente uma proposta, não gere nem modifique ainda”. Para cartões de perguntas, siga [Consultoria criativa e confirmação](../studio-creative/); para propostas de tela, siga [Revisão e aplicação de sugestões](../agent-proposals/).

Propostas válidas que não exigem confirmação são executadas automaticamente, portanto nem toda alteração tem um botão “Aplicar”. A conclusão da geração de um resultado também não significa que ele tenha sido adicionado à tela.

Um Agent compatível com criação de arquivos pode gerar trabalhos como páginas web, que são sincronizados automaticamente com a tela após as verificações, sem clicar em “Adicionar” em cada item. Para continuar alterando, peça “atualize o trabalho original e preserve o layout da tela”. Veja as etapas em [Exemplo de página de evento](../studio-file-works/).

![Cartão de perguntas com opções de imagem, respostas próprias e confirmação](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/SHVlSL3N1NEAAAAAQXAAAAgADuimAQFr/original)

> Cartão de perguntas com opções de imagem, respostas próprias e confirmação

![Referência da tela e botão de remoção destacados em vermelho](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/TefzQpmeLEwAAAAAQFAAAAgADuimAQFr/original)

> Referência da tela e botão de remoção destacados em vermelho

Antes de enviar imagens, confira as miniaturas e confirme que o Agent selecionado é capaz de interpretá-las.

## Consultar o uso da execução

O rodapé das mensagens do assistente mostra o uso quando há dados; é possível consultar detalhes de entrada/saída do modelo e estatísticas de mídia. “Parcial” ou “Desconhecido” indica que alguns serviços não forneceram dados completos, não que o consumo seja zero ou que o valor corresponda à cobrança. Gerar novamente cria uma nova tarefa, e interromper não garante que um serviço externo não tenha aceitado a solicitação.
