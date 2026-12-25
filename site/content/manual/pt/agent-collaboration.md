# Integração entre Artis e Agent: visão geral

O Agent pode combinar a tela atual com sua descrição para propor sugestões criativas. Ele não modifica o conteúdo ignorando as regras da tela: o aplicativo anfitrião verifica se a operação é compatível, se o alvo é válido e se é necessária sua confirmação.

## Fluxo de colaboração

O Artis fornece a tela; o aplicativo anfitrião conecta o Agent e fornece o contexto criativo atual. O Agent propõe sugestões de acordo com seu objetivo, e o anfitrião as valida e processa conforme a política de execução. O Agent Studio executa automaticamente as propostas aprovadas pela validação que não exigem confirmação; as demais aguardam sua decisão de aplicar ou rejeitar. Perguntas e respostas comuns não modificam a tela automaticamente.

A sequência recomendada é: descrever o objetivo e fornecer o contexto necessário, acompanhar a execução e o estado das alterações, confirmar os alvos e riscos quando solicitado e, por fim, conferir o resultado efetivo na tela. Para discutir uma direção ou confirmar um plano de geração antes de começar, consulte [Consultoria criativa e confirmação](../studio-creative/); para uma tarefa completa, veja [Da ideia à entrega na prática](../studio-quickstart/).

## Leitura por tema

- [Contexto da tela e conversa](../agent-context/)
- [Revisão e aplicação de sugestões](../agent-proposals/)
- [Alterações de versão e limites de confirmação](../agent-safety/)

O Artis não depende de Agent. Para a API e a configuração de políticas do Canvas Bridge, consulte a [referência para desenvolvedores](../canvas-agent/).
