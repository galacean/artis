# Colaboração na tela em várias janelas

Janelas que abrem o mesmo projeto no mesmo serviço compartilham o conteúdo da tela. Você pode mostrar a composição completa em uma janela e ampliar o título para editá-lo em outra. Alterações no texto são sincronizadas entre as duas, enquanto zoom, deslocamento e seleção são independentes.

![Duas janelas do mesmo projeto com zoom independente](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/mivyTKkMSB4AAAAAQWAAAAgADuimAQFr/original)

> Duas janelas do mesmo projeto com zoom independente

O número de usuários online conta as janelas da tela conectadas ao projeto. Uma pessoa com duas janelas abertas também conta como duas conexões.

## Edição e desfazer

As edições de cada janela são sincronizadas automaticamente. Alterações em propriedades diferentes podem ser mescladas; quando a mesma propriedade é alterada simultaneamente, confira o resultado final após a sincronização.

Desfazer e refazer seguem os registros iniciados na janela atual: revertem alterações registradas nessa janela, sem desfazer diretamente as de outra. As mudanças causadas por desfazer também são sincronizadas com as demais janelas. A geração em si não faz parte do histórico da tela; após reabrir uma janela, não dependa da pilha anterior de desfazer para recuperar o trabalho.

## Propostas do Agent e edição simultânea

Antes de enviar uma tarefa para a tela, o ambiente de trabalho aguarda a sincronização das alterações atuais e fornece o estado salvo da tela do projeto como contexto. Ao aplicar uma proposta, também verifica a versão e o conteúdo da tela compartilhada para evitar que uma proposta antiga sobrescreva atualizações.

A edição fica temporariamente bloqueada na janela atual durante a aplicação de uma proposta; outras janelas ainda podem alterar a tela compartilhada. Se o estado mudar no momento do envio, o ambiente de trabalho sincronizará novamente a tela atual. Confira o resultado e peça ao Agent uma nova proposta baseada no estado mais recente; não reenvie repetidamente uma operação desatualizada. Veja [Alterações de versão e limites de confirmação](../agent-safety/).

## Interrupção da conexão

Quando a barra de título mostrar “Reconectando colaboração”, as alterações da janela atual ainda podem estar aguardando sincronização. Mantenha a janela aberta, verifique o serviço local e a rede e aguarde a conexão voltar. Após a recuperação, o sistema sincroniza novamente e envia as edições pendentes; confirme o estado de salvamento antes de fechar a janela.

Se a sincronização falhar, confira os detalhes do erro no indicador de estado e use a opção de tentar novamente disponível. Durante uma interrupção, a composição atual pode ainda não estar salva; não atualize a página, para não perder alterações não sincronizadas.

Continue em [Salvar, recuperar e exportar](../studio-delivery/) e [Viewport, histórico e atalhos](../canvas-viewport/).
