# Glossário

- **Artis**: Um runtime de edição de canvas baseado em navegador.
- **SceneArtis**: Um modo do Artis que utiliza cenas do Galacean Effects como fonte de dados e pode suportar fluxos de trabalho de cena e viewport.
- **Galacean Effects**: A estrutura subjacente que fornece recursos de renderização em tempo real e runtime de cena ao Artis.
- **Produto host**: Uma aplicação criativa que integra o Artis e fornece sua própria interface, escopo de funcionalidades e comportamento de persistência de dados.
- **Agent Studio**: O espaço de trabalho criativo nativo de IA no diretório `apps` do repositório, combinando um canvas, conversas com agentes, design de UI e geração de mídia.
- **Canvas Bridge**: A interface controlada no Agent SDK que conecta um agente a um canvas do Artis. Consulte [Colaboração entre Artis e Agente](../agent-collaboration/) para fluxos de trabalho do usuário e [Documentação para Desenvolvedores](../developer-overview/) para integração.
- **Proposta**: Um conjunto de operações de canvas solicitadas por um agente. Passar na validação não significa que foi aplicada; a execução segue a política do produto, com confirmação do usuário quando necessário.
- **Revisão do canvas**: Identifica o estado do canvas no qual uma proposta foi baseada. Quando a revisão muda, a proposta torna-se obsoleta e deve ser recriada a partir do estado mais recente.
- **Artefato de UI**: Um protótipo, visual ou sistema de design gerado por um fluxo de trabalho de UI. A geração, a pré-visualização e a adição ao canvas são etapas separadas.

Produtos host integrados podem personalizar nomes de funcionalidades e capacidades expostas. Este glossário utiliza a terminologia do Artis e do Agent Studio; siga os rótulos exibidos no seu produto host.

- **Canvas compartilhado**: Os itens de projeto e edições sincronizados entre janelas do Agent Studio; a seleção e o viewport permanecem locais em cada janela. Consulte [Colaboração de Canvas entre Janelas](../studio-collaboration/).

- **CreativeBrief**: Objetivos, restrições e proveniência estruturados para uma tarefa criativa; consulte [arquitetura](../developer-ai-native-architecture/).
- **Cartão de interação**: Uma interface de coleta de requisitos ou confirmação; o histórico enviado e as interações pendentes atuais têm estados diferentes.
- **Recibo**: Um resultado de execução com status, elementos afetados e snapshot; uma declaração do modelo não pode substituí-lo.
- **Revisão montada**: A versão do artefato de UI efetivamente utilizada no canvas, que pode diferir de uma versão histórica pré-visualizada.
