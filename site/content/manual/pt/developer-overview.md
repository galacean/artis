# Visão Geral da Documentação para Desenvolvedores

O Artis fornece uma tela editável para produtos criativos nativos de IA. O Agent SDK conecta o contexto da tela e a execução controlada a um agente. Adote apenas a tela, conecte um agente existente ou use `apps` como referência completa de workspace. Para operações de produto, consulte o [tutorial](../studio-quickstart/).

## Escolha um Caminho de Integração

| Caminho | Componentes | Responsabilidades do host | Comece aqui |
| --- | --- | --- | --- |
| Apenas tela | `@galacean/artis`, módulos opcionais de UI/exportação | Contêiner, elementos, ferramentas, assets, salvamento, ciclo de vida | [Integração do Artis](../developer-artis/) |
| Tela + agente existente | Artis + `@galacean/artis-agent-sdk` | Transporte de modelo, UI de confirmação, recibos, sessões, deduplicação | [Seu próprio agente](../developer-agent-integration/) |
| Aplicação criativa completa | Referência `apps/web`, `apps/daemon`, `packages/app-protocol` | Produto, runtimes, workflows, armazenamento, implantação | [Integração do Studio](../developer-studio-integration/) |

Uma tela não precisa de modelo, daemon ou protocolo de projeto do Studio. Uma conexão de agente não exige workflows de UI/mídia. Os módulos de aplicação completa são referências de código-fonte, não serviços fornecidos automaticamente pelo SDK público.

## Escolher pacotes por finalidade

Comece com `@galacean/artis` para incorporar apenas o canvas. Acrescente o Agent SDK para permitir que o seu agente o edite. Integre o App Service para salvar projetos, compartilhar o canvas ou entregar arquivos.

| Grupo | Pacote ou CLI | Finalidade |
| --- | --- | --- |
| `canvas-sdk` | [`@galacean/artis`](../../api/artis/) | Editar o canvas e cenas animadas no navegador |
|  | [`@galacean/artis-agent-sdk`](../../api/agent-sdk/) | Permitir ao agente ler o canvas, validar propostas e executar comandos |
|  | [`@galacean/export-media`](../../api/export-media/) | Exportar cenas como vídeo, animação ou imagem |
| `design-sdk` | [`@galacean/design-system`](../../api/design-system/) | Analisar `DESIGN.md` e gerar temas de design |
|  | [`@galacean/design-system-ui`](../../api/design-system-ui/) | Pré-visualizar e editar temas em React |
|  | [`@galacean/ppt-editor`](../../api/ppt-editor/) | Editar slides e elementos SVG em React |
| `document-sdk` | [`@galacean/artis-document-renderers`](https://github.com/galacean/artis/tree/main/packages/document-renderers) | Fornecer visualizadores de PDF, páginas, planilhas e modelos 3D para cartões |
| `app-service-sdk` | [`@galacean/artis-app-protocol`](../../api/app-protocol/) | Partilhar pedidos, eventos e formatos de arquivo entre cliente e servidor |
|  | [`@galacean/artis-app-client`](https://github.com/galacean/artis/tree/main/packages/app-client) | Conectar ao serviço de projetos, assinar eventos e montar documentos com `/renderer` |
|  | [`@galacean/artis-app-server`](https://github.com/galacean/artis/tree/main/packages/app-server) | Fornecer serviços de projeto, colaboração e tarefas e integrar o seu agente |
|  | [`@galacean/artis-workspace`](https://github.com/galacean/artis/tree/main/packages/workspace) | Declarar e verificar arquivos do espaço de trabalho e entregar obras; inclui `artis-workspace` |
|  | [`@galacean/artis-plugins`](https://github.com/galacean/artis/tree/main/packages/plugins) | Ativar design de UI, geração de multimédia e slides SVG; registrar ferramentas, modos e visualizadores |
| `cli` | [`@galacean/artis-connect`](../artis-connect/) | Iniciar o serviço local e emparelhar a página com o seu agente |

## Relações do Sistema

O Galacean Effects fornece renderização e execução de cena. O Artis é responsável por elementos, interações, comandos e histórico. O Canvas Bridge lê snapshots e valida e executa comandos permitidos. O host é responsável por modelos, decisões do usuário, projetos e persistência. Consulte [Infraestrutura Criativa Nativa de IA](../developer-ai-native-architecture/).

## Ordem Recomendada

1. Escolha um modo de dados: Artis para elementos de negócio; SceneArtis para dados JSONScene existentes do Effects ou animação de cena.
2. Inicialize em um contêiner com dimensões diferentes de zero e conecte edição, salvamento e descarte.
3. Adicione contexto do Bridge, validação, confirmação, execução e feedback de recibo quando necessário.
4. Adicione geração, consultoria, artefatos, colaboração e recuperação para o seu negócio. Versões compartilhadas e autorização do host exigem design explícito.

## Referências da Tela e Extensões

- [Tela do Artis](../developer-artis/) e [cenas do SceneArtis](../developer-scene/)
- [Eventos e integração com o host](../developer-events/) e [contratos de dados](../developer-data/)
- [Extensões](../developer-extensions/), [atalhos de teclado](../developer-keybindings/) e [configuração do Gizmo](../developer-gizmo-config/)
- [UI do editor de elementos](../developer-element-editor/) e [solução de problemas](../developer-troubleshooting/)
- [Canvas Bridge](../canvas-agent/), [seu próprio agente](../developer-agent-integration/) e [Studio](../developer-studio-integration/)

Consulte a [API do Artis](../../api/artis/) e a [API do Agent SDK](../../api/agent-sdk/) para exportações. Os comandos estão no [guia de desenvolvimento](https://github.com/galacean/artis/blob/HEAD/docs/developing.md). Verifique versões e dependências de pares em relação aos pacotes que você realmente consome.
