# Geração e Reutilização de Mídia

O Agent Studio usa provedores e modelos de mídia configurados de forma independente para imagens, vídeo e áudio. As ações disponíveis dependem do serviço e do modelo; modelos de chat e de mídia não se substituem entre si.

## Descreva a Tarefa ao Agente Geral

Ative Media Generation em Configurações → Plugins e configure o fornecedor de multimédia e o modelo. Descreva a finalidade, o estilo, as dimensões, as imagens de referência ou a duração na conversa normal. Desativar o plugin oculta a geração independente e a regeneração; os recursos salvos continuam acessíveis. UI Design ainda pode chamar modelos de imagem e gerar custos.

Para imagens, discuta a direção e use [consulta e confirmação](../studio-creative/) antes de gerar. A consulta estruturada atual abrange imagens e UI; vídeo/áudio não necessariamente oferecem o mesmo fluxo de cartão de confirmação.

Se uma ação estiver indisponível ou for rejeitada, verifique o provedor, o tipo de saída e o modelo nas configurações de mídia. O suporte a imagem de referência, máscara e expansão varia; a geração de imagens por si só não implica todas as capacidades de edição.

## Pré-visualizar e Regenerar

Os cartões de ativos concluídos mostram tipo, nome, tamanho e resultado. Inspecione ou reproduza o conteúdo antes de reutilizá-lo. Vídeo e áudio têm controles de reprodução. A ausência de informações do provedor não significa uso zero nem execução bem-sucedida.

Regenerar cria uma nova tarefa e pode consumir mais cota do serviço. Isso não substitui ativos já usados na tela. Use uma ação de substituição de origem compatível ou adicione o novo ativo e ajuste a composição.

![Cartão do resultado da imagem gerada e ações seguintes](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/sXeGS528tVMAAAAAQZAAAAgADuimAQFr/original)

> Cartão do resultado da imagem gerada e ações seguintes

## Adicione Ativos à Tela

Arraste resultados de imagem/vídeo para a tela, ou importe arquivos locais compatíveis pelos controles de adição. A posição de soltura coloca o novo elemento; vários arquivos são deslocados nas proximidades. Inspecione a seleção e o conteúdo resultantes.

O áudio pode ser reproduzido e visualizado como ativo do projeto, mas não pode ser arrastado como imagens/vídeo. Diferencie adicionar um elemento de substituir sua origem. Um anexo de chat é contexto, não inserção automática na tela.

## Recortar e Expandir

Selecione uma imagem, abra Recortar, ajuste a região e aplique. O recorte altera a região exibida na tela em vez de gerar outra imagem.

A expansão requer um modelo de imagem compatível. Selecione a imagem, ajuste a região de destino e verifique o tamanho e o modelo antes de escolher **Margem de expansão**. Acompanhe o progresso e inspecione a imagem importada. Após parar, inspecione o estado da tarefa e da imagem. **Tentar Importar Novamente** restaura a inserção de um resultado já gerado.

![Grade, dimensões e ação de recorte da imagem](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/FGBPRZqp0_8AAAAAQOAAAAgADuimAQFr/original)

> Grade, dimensões e ação de recorte da imagem

O editor de recorte expõe largura, altura, proporção e um retângulo visível. Revise a área mantida antes de pressionar **Recortar**.

![Limites da expansão da imagem com geração em andamento](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/XdjmTYuUpqsAAAAAQPAAAAgADuimAQFr/original)

> Limites da expansão da imagem com geração em andamento

O estado de progresso exibe **Parar** e uma barra de progresso. Verifique a imagem importada após a conclusão da geração.

A geração é trabalho externo. O desfazer da tela afeta o histórico de edição compatível e não retira solicitações aceitas nem cobranças. As dimensões, a proporção e o formato retornados determinam a saída real.

## Animação e Anexos de Chat

Imagens na tela podem reproduzir GIFs, enquanto capturas de tela estáticas e exportações de imagem não retêm animação. A exportação de vídeo para GIF é um recurso separado.

Pode anexar até 8 arquivos por mensagem. Ao usar imagens como referência, confirme que o agente suporta o formato e a entrada visual. Para discutir animações, pode fornecer fotogramas-chave estáticos. Consulte [Anexos da conversa](../studio-chat/).

## Quando um Resultado Está Indisponível

Verifique por etapa: serviço/modelo antes da geração; estado de erro e aceitação após falha da tarefa; tipo de ativo, acessibilidade e bloqueios da tela para solturas com falha; e se a geração já foi bem-sucedida antes de tentar importar novamente. Evite solicitações pagas duplicadas enquanto a configuração ou o estado da tarefa estiverem incertos. Consulte as [Perguntas Frequentes](../faq/) e a [entrega](../studio-delivery/).

[Plugins, slides e Skills](../studio-plugins/)
