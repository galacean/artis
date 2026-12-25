# Manual do Artis

O Artis traz a edição de canvas em tempo real para os fluxos de trabalho criativos e pode ser combinado com agentes e aplicações nativas de IA. Este manual ajuda as pessoas que utilizam estas capacidades a encontrar o ponto de entrada de produto certo e o percurso de leitura adequado à sua tarefa.

O Agent Studio salva projetos e arquivos no serviço conectado. A conversa da página inicial segue um roteiro. Para fazer uma edição real com seu agente, comece pelo [Artis Connect](./artis-connect/).

## O Que Pode Fazer com o Artis

- **Editar uma composição**: Organize texto, imagens, vídeo e outros itens num canvas; ajuste o layout, a ordem e a viewport.
- **Colaborar com um agente**: Permita que um agente utilize o canvas atual como contexto, proponha alterações e as execute segundo a política do anfitrião, com a sua revisão quando necessário.
- **Criar num espaço de trabalho nativo de IA**: Gira projetos, converse com um agente, gere protótipos de UI ou elementos visuais e crie ou reutilize recursos de media no Agent Studio.
- **Integrar e expandir**: Os programadores podem utilizar a [Documentação para Programadores](./developer-overview/) separada para a arquitetura de runtime, a configuração do Artis/SceneArtis e o Canvas Bridge.

## Escolher um Ponto de Partida

| O seu objetivo | Comece aqui | O que vai aprender |
| --- | --- | --- |
| Compreender o Artis e onde se aplica | [Introdução](./getting-started/) · [Ambientes e Percursos de Leitura](./product-environments/) | Como o Artis, o Agent Studio e os produtos anfitriões diferem |
| Aprender o canvas e editar itens | [Capacidades do Canvas do Artis](./canvas/) · [Editar e Organizar uma Composição](./canvas-editing/) · [Viewport, Histórico e Atalhos](./canvas-viewport/) | Modos de canvas, além de tópicos de edição, viewport e cena |
| Pedir ao agente para alterar elementos específicos | [Visão Geral da Colaboração](./agent-collaboration/) · [Revisar e Aplicar Sugestões](./agent-proposals/) | Contexto, revisão de propostas, aplicação de alterações e limites de confirmação |
| Criar com o espaço de trabalho | [Aplicações Nativas de IA do Artis](./ai-native-apps/) · [Plugins, slides e Skills personalizados](./studio-plugins/) | Projetos, conversas, design, mídia e plugins opcionais |
| Criar uma página de inscrição que possa ser revisada | [Criar uma página de inscrição](./studio-file-works/) · [Salvar, Recuperar e Exportar](./studio-delivery/) | Acesso a arquivos, sincronização, snapshots, conflitos, recuperação e exportação |
| Criar um pôster e um protótipo interativo | [Tutorial: De uma Ideia a um Entregável](./studio-quickstart/) · [Consulta e Confirmação Criativas](./studio-creative/) · [Protótipos de UI, Visuais e Sistemas de Design](./studio-ui-design/) | Consulta, sistemas de design, geração e entrega |
| Configurar o Studio e compartilhar a tela | [Espaço de Trabalho, Serviços e Projetos](./studio-workspace/) · [Colaboração em Canvas entre Janelas](./studio-collaboration/) | Serviços locais ou remotos, estado compartilhado do projeto e preferências pessoais |
| Resolver um problema ou consultar um termo | [FAQ](./faq/) · [Glossário](./glossary/) | Resolução de problemas num único artigo ou consulta de conceitos do produto |
| Integrar o Artis a um produto | [Visão Geral da Documentação para Desenvolvedores](./developer-overview/) · [Referência da API](../api/) | Somente a tela, seu próprio agente ou um espaço de trabalho completo |

## Múltiplas Janelas e Preferências Pessoais

No Agent Studio, utilize a [colaboração de canvas](./studio-collaboration/) para sincronizar o mesmo projeto entre janelas e as [definições do espaço de trabalho](./studio-workspace/) para escolher o idioma de apresentação, o tema e as notificações de tarefas.

## Percursos de Leitura Sugeridos

1. **Utilizadores iniciantes**: [Introdução](./getting-started/) → [Canvas do Artis](./canvas/) → [Viewport, Histórico e Atalhos](./canvas-viewport/). Saiba quais capacidades o seu produto expõe antes de explorar as operações do canvas.
2. **Criação assistida por agente**: [Artis e Colaboração com Agentes](./agent-collaboration/) → [Aplicações Nativas de IA do Artis](./ai-native-apps/) → [FAQ](./faq/). Cada visão geral remete para tópicos que podem ser lidos de forma independente.
3. **Resolução de problemas**: Comece pela [FAQ](./faq/). Encontre o fluxo de trabalho relevante de canvas, agente, configuração do serviço, geração, gravação ou exportação e, em seguida, regresse ao respetivo guia conforme necessário.
4. **Integrar ou expandir o Artis**: Comece pela [Documentação para Programadores](./developer-overview/) separada e, depois, leia sobre o Artis, o SceneArtis ou o Canvas Bridge e a [referência da API](../api/).

## Antes de Começar

- O Artis é um runtime de edição de canvas baseado em browser. O Galacean Effects fornece a renderização em tempo real e o runtime de cena subjacentes. Os criadores trabalham através da UI do produto anfitrião; o processamento do runtime trata dos dados de cena. Consulte a documentação para programadores para a integração e os dados de cena.
- O Artis, o Agent SDK e o Agent Studio são camadas diferentes. O SDK fornece uma interface controlada de colaboração de canvas; o Agent Studio combina conversas, edição de canvas, design e fluxos de trabalho de media numa aplicação.
- O canvas do site público é uma demonstração de funcionalidades, não o editor completo do Agent Studio nem uma representação de todos os produtos integrados.
- Os anfitriões integrados configuram as suas próprias ferramentas de canvas e tipos de itens. O comportamento de gravação, recuperação e exportação segue a implementação de cada anfitrião. Siga a sua interface e mensagens.

## Ambientes de Produto

O Artis pode ser integrado a outros produtos criativos. O Agent Studio é o espaço de trabalho criativo nativo de IA no diretório `apps` do repositório, com uma interface no navegador que se conecta a um App Service local ou remoto. Projetos e arquivos ficam no serviço conectado; mudar de serviço não migra os projetos. Consulte [Espaço de trabalho, serviços e projetos](./studio-workspace/) para saber como se conectar.

Os serviços de agente e de geração de mídia são configurados separadamente. Os modelos e as tarefas de geração disponíveis dependem do provedor, do modelo e dos recursos suportados configurados. Outros produtos integrados usam seus próprios serviços e armazenamento; consulte [Ambientes e percursos de leitura](./product-environments/).

## Começar com uma Tarefa Completa

Para criar arquivos de páginas web que possam continuar sendo editados, comece pelo [tutorial da página de evento](./studio-file-works/). Para um pôster e um protótipo interativo, siga o [tutorial da ideia à entrega](./studio-quickstart/) e depois explore a [consulta](./studio-creative/) e os [sistemas de design de UI](./studio-ui-design/). Os desenvolvedores podem escolher somente a tela, seu próprio agente ou um espaço de trabalho completo nos [percursos de integração](./developer-overview/).
