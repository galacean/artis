# Revisão e aplicação de sugestões

Uma proposta do Agent contém uma ou mais operações na tela. O Agent Studio executa automaticamente propostas aprovadas pela validação que não exigem confirmação; quando a confirmação é necessária, aguarda sua decisão de aplicar ou rejeitar. Um anfitrião integrado pode adotar outra política.

## Examine as sugestões

Leia a descrição da proposta e confira o alvo, a mudança esperada e o alcance da operação. No Agent Studio, a linha de estado da proposta mostra o estado de validação/execução e a descrição da tarefa; quando aguarda confirmação, mostra os riscos e as opções disponíveis. Outros anfitriões exibem essas informações em suas próprias interfaces. Passar na validação não significa que a execução foi bem-sucedida: confira o estado final e o resultado na tela.

As propostas que exigem confirmação exibem um cartão de “Aplicar/Rejeitar”, e a decisão cabe ao usuário.

## Como entender os estados

| Estado na interface | Significado | Ação recomendada |
| --- | --- | --- |
| Validando | O produto está verificando as operações e os alvos | Aguarde o fim da validação e não envie novamente |
| Pode ser aplicada / Confirmação necessária | A validação passou; operações sem confirmação serão executadas automaticamente, e as demais aguardam uma decisão | Aguarde a execução automática ou confira alvo, alcance e riscos antes de confirmar |
| Aplicando | A operação foi enviada à tela para execução | Aguarde a conclusão e evite editar ao mesmo tempo |
| Aplicada | A tela informou que a operação foi concluída | Confira o resultado antes de decidir o próximo passo |
| A tela já foi alterada | O estado em que a proposta se baseava está desatualizado | Examine a tela atual e solicite uma nova sugestão |
| Não compatível com a tela atual | O anfitrião ou a seleção atual não pode executar a operação | Escolha outro alvo ou use uma operação manual oferecida pelo produto |
| Falha na operação | A execução ou a sincronização do resultado falhou | Confira o erro e a tela atual antes de tentar novamente |

## Aplicar ou rejeitar

Quando uma proposta exigir confirmação, escolha “Aplicar” se estiver de acordo com o esperado; caso contrário, escolha “Rejeitar” e explique os ajustes necessários. Aguarde o estado “Aplicada” e confira a tela. Confirmar requisitos criativos ou visualizar um resultado de UI são etapas distintas e não aplicam a proposta de tela por você.

O botão de rejeição aparece apenas em propostas com confirmação explícita. Operações válidas que não exigem confirmação são executadas automaticamente; não é possível impedi-las esperando por um botão. Para discutir antes de agir, indique na tarefa “apenas sugira, não modifique por enquanto”. Após a execução, confira o resultado e desfaça usando o histórico de tela disponível ou solicite uma revisão.

## Quando uma operação falha

Se uma proposta falhar ou realizar apenas parte das alterações, leia primeiro o erro e o estado de execução na interface. Confira o conteúdo atual da tela antes de tentar novamente, dividir a tarefa ou solicitar outra sugestão, evitando repetir operações enquanto o estado não estiver claro.

“Tentar enviar novamente” e “Tentar sincronizar novamente” recuperam os processos de comunicação e salvamento do resultado; não iniciam uma nova geração. A operação pode já ter sido aplicada à tela enquanto o resultado aguarda sincronização. Confira a tela e o erro antes de usar a opção de recuperação da interface; não reenvie a mesma alteração para substituir o registro do resultado.

Para situações em que a tela muda após a proposta, consulte [Alterações de versão e limites de confirmação](../agent-safety/).
