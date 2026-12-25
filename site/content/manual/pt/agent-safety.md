# Alterações no Canvas e Confirmação

Uma proposta está vinculada à revisão do canvas usada para criá-la. Quando essa revisão muda, a proposta torna-se obsoleta e deve ser recriada a partir do canvas mais recente para evitar a sobrescrita de edições mais novas.

## Propostas Após Alterações no Canvas

Se você ou outra operação editar o canvas após a criação de uma proposta, inspecione o resultado atual. Se a interface indicar que a proposta está obsoleta ou que a revisão do canvas não corresponde mais, não reaplique a proposta antiga. Peça ao agente para criar uma nova sugestão a partir do canvas atual.

A revisão do canvas protege as edições mais novas de serem sobrescritas por uma proposta mais antiga. Ao ver um status de canvas alterado, confirme quais edições já estão presentes e, em seguida, solicite novamente a alteração restante. Não ignore a verificação de revisão nem force a execução de uma proposta antiga.

## Operações de Alto Risco

A exclusão remove os itens de destino, a substituição sobrescreve o conteúdo de destino e as alterações em massa aplicam-se a vários itens. Verifique os destinos e o impacto da operação e, em seguida, siga o prompt de confirmação do host. Em caso de dúvida, rejeite a proposta ou restrinja o seu escopo.

Para alterações difíceis de reverter, solicite propostas menores e inspecione o canvas após cada uma. Se uma confirmação listar vários destinos, verifique cada destino antes de decidir.

## Enquanto o Agente Está Trabalhando

O Agent Studio bloqueia os controles de edição na janela atual enquanto aplica operações no canvas. Outras janelas colaborativas ainda podem alterar o canvas do projeto. Os commits de propostas verificam a versão e o conteúdo do canvas compartilhado; se forem alterados, sincronize e inspecione o resultado antes de solicitar uma nova proposta. Aguarde a conclusão da execução antes de editar novamente e verifique se há alterações parciais após uma falha. Os hosts integrados definem sua própria política de bloqueio.

O Agent Studio mantém as mensagens e a atividade enquanto uma tarefa é executada. Ele bloqueia a troca de projeto ou conversa enquanto o agente aguarda o resultado de um comando de canvas ou aplica uma proposta. Conclua ou interrompa a execução e, em seguida, troque e inspecione o canvas.

## Requisitos e Confirmação do Canvas Têm Escopos Separados

A confirmação de requisitos abrange o plano de geração; ela não autoriza edições arbitrárias no canvas. As operações no canvas têm sua própria política e requisitos de confirmação. Os artefatos gerados ainda podem exigir inserção explícita ou troca de versão. Consulte [Consultoria Criativa e Confirmação](../studio-creative/).

O produto host define permissões e níveis de risco; o texto de um agente não pode substituir a confirmação do produto. Para integração de desenvolvedores, consulte [Integração do Canvas Bridge](../canvas-agent/).
