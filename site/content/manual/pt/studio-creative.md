# Consultoria criativa e confirmação

Você não precisa começar com um prompt completo. Pode discutir a finalidade e a direção com o Agent, completar os requisitos, confirmar o plano e então gerar. O Agent Studio separa a coleta de perguntas da execução da geração; os fluxos criativos estruturados atuais abrangem design de UI e imagens.

## Comece pelo objetivo

Descreva o problema que o trabalho deve resolver, seu público, onde será usado, as referências existentes e o que deve ser preservado. Por exemplo:

```text
我想为创作工作坊做一张活动海报。
请先建议两种视觉方向，确认用途、比例和文案后再生成。
我已经确定活动名称，不要改写；其他细节可以给建议。
```

O Agent pode explicar suas sugestões antes de apresentar um cartão de perguntas ou executar diretamente se houver informações suficientes. Se quiser revisar o plano primeiro, diga isso claramente. Enviar o cartão pode dar continuidade à geração; se quiser apenas discutir, confira a descrição do cartão ou use “Cancelar tarefa”.

## Responda ao cartão de perguntas

O cartão pode conter campos de texto, escolha única, múltipla escolha e valores numéricos. Preencha os campos obrigatórios e confira as opções recomendadas; para outra resposta, use a entrada personalizada permitida pelo cartão. A indicação de recomendação não faz a escolha por você.

Clique em “Confirmar” para enviar as respostas desta rodada ou em “Cancelar tarefa” para encerrar a consulta. Após o envio, o cartão permanece com estado de enviado; cartões antigos não podem alterar uma nova versão dos requisitos. Se outra janela já tratou da mesma pergunta, atualize o estado antes de continuar, sem reenviar respostas antigas repetidamente.

![Cartão de perguntas com opções de imagem, respostas próprias e confirmação](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/SHVlSL3N1NEAAAAAQXAAAAgADuimAQFr/original)

> Cartão de perguntas com opções de imagem, respostas próprias e confirmação

Antes de enviar, confira os campos obrigatórios, como finalidade, proporção e texto.

Quando houver apenas uma pergunta pendente e não houver anexos nem referências a elementos, você também pode responder em linguagem natural diretamente na caixa de entrada; o ambiente de trabalho encaminhará a resposta à consulta. Se houver várias perguntas pendentes, escolhas precisas ou erros de validação, prefira o cartão correspondente.

## Gere após confirmar o plano

Antes de enviar o cartão ou uma solicitação explícita de geração, confira tipo de trabalho, quantidade, proporção/dimensões, conteúdo, estilo e referências. A interação atual coleta e envia respostas por cartões de perguntas; não há uma etapa fixa com cartão separado de “confirmação final”. Para design de UI, confira também protótipo interativo ou peça visual, dispositivo, especificação de design e política de imagens: gerar ilustrações ou usar imagens provisórias afeta o resultado e as chamadas de geração.

Para mudar o plano, envie novos requisitos claros para que o Agent os atualize e confirme novamente. Não use um cartão antigo para confirmar um plano alterado. Cancelar apenas encerra a tarefa atual; não apaga trabalhos existentes nem retira solicitações já aceitas pelo serviço.

![Geração de imagem após enviar os requisitos](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/5AHURY70OLkAAAAAQWAAAAgADuimAQFr/original)

> Geração de imagem após enviar os requisitos

Ao enviar pelo atalho “Design de UI”, resultado, dispositivo e especificação selecionados seguem diretamente com a mensagem, sem uma caixa de confirmação adicional; a expansão de imagem na tela é enviada pelo botão de aplicação. Essas ações explícitas não exigem repetir o questionário de consulta; confira as entradas e configurações antes de executar.

## Diferencie três operações

| Operação | O que é confirmado | O que verificar depois |
| --- | --- | --- |
| Confirmação de requisitos criativos | Trabalho e alcance a gerar nesta rodada | Estado da geração e resultados |
| Confirmação de proposta para a tela | Alterações específicas nos elementos atuais | Estado da execução e mudanças na tela |
| Adicionar ou alternar um resultado | Uso de um resultado/versão na tela | Estado de montagem e versão atuais na tela |

Confirmar requisitos não significa que uma proposta de tela foi aplicada nem que o resultado foi adicionado. Propostas de tela válidas que não exigem confirmação adicional podem ser executadas automaticamente; veja [Revisão e aplicação de sugestões](../agent-proposals/).

## Continue após uma interrupção

Reabra o projeto e a conversa originais e confira as perguntas pendentes e o estado da tarefa. Respostas enviadas aparecem no histórico; se houver perguntas pendentes, continue pelo cartão mais recente. Reconectar não transforma uma confirmação antiga em autorização para um novo plano.

Se o envio falhar, confira primeiro o estado atual e o erro. A tarefa pode ter sido aceita enquanto o resultado ainda aguarda sincronização; não crie imediatamente outra geração paga. “Gerar novamente” uma imagem cria uma nova tarefa; “Continuar” um rascunho de UI inacabado é outro caminho de recuperação, descrito em [Salvar, recuperar e exportar](../studio-delivery/).

## Continue iterando após a geração

Confira o resultado antes de decidir adicioná-lo à tela, reutilizar recursos ou fazer alterações locais. Em um protótipo de UI, indique a versão e as regiões a preservar; para imagens, esclareça se deseja gerar um novo recurso, substituir a imagem atual ou apenas ajustar o layout da tela. Quanto mais claros o alvo e as restrições, mais fácil será verificar o resultado.

Continue em [Exemplo completo](../studio-quickstart/), [Design de UI](../studio-ui-design/) e [Criação de mídia](../studio-media/).
