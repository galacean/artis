# Conceitos e modos da tela

O Artis fornece uma tela interativa no navegador para produtos criativos. A tela organiza elementos e permite visualizar o resultado da edição; a barra de ferramentas, o painel de propriedades, as opções de salvamento e os métodos de exportação são definidos pelo produto anfitrião. Identifique primeiro os modos e ferramentas disponíveis no produto atual e siga as orientações em [Editar e organizar a composição](../canvas-editing/).

## Tela, viewport e elementos

- **Tela** é a área em que o conteúdo criativo é organizado e editado.
- **Viewport** determina qual parte da tela é visível e em que escala; ampliar, reduzir e deslocar mudam a forma de visualização.
- **Elementos** são objetos editáveis na tela, como texto, imagem, vídeo, animação ou contêiner. Seus tipos e propriedades dependem do modo atual e do produto anfitrião.

## Elementos comuns

- **Texto**: usado em títulos, descrições e outros conteúdos. No Agent Studio, é possível ajustar fonte, tamanho, peso, alinhamento, cor e contorno após selecionar o texto; anfitriões integrados oferecem propriedades conforme sua integração.
- **Imagens e vídeos**: no Agent Studio, podem ser importados e posicionados como elementos independentes; imagens podem ser recortadas e conteúdo compatível pode ser baixado nos formatos de exportação disponíveis. Os recursos de importação, edição e exportação de outros anfitriões são definidos por eles.
- **Pranchetas, grupos e cartões**: organizam conjuntos de elementos ou abrigam resultados como protótipos e especificações de design. Algumas operações aparecem somente na barra de ferramentas ou no menu de contexto de determinadas seleções.
- **Animações**: contêm conteúdo Galacean Effects, com pré-visualização e exportação diferentes das de imagens estáticas. O Agent Studio pode pré-visualizar animações e exportar uma animação individual como JSON.

Depois que um elemento é selecionado, a barra de ferramentas muda conforme o tipo e a quantidade de elementos selecionados. Se uma operação não aparecer, verifique se a tela está pronta, se o tipo de seleção é compatível e se o Agent não a bloqueou temporariamente.

## Imagens GIF

Os recursos de imagem do Artis oferecem decodificação de GIF e reprodução na tela, continuando a participar do layout como elementos de imagem. A reprodução respeita os atrasos dos quadros e as informações de repetição do recurso; capturas estáticas e exportações PNG, JPEG e WebP não preservam a animação. No Studio, é possível adicionar o arquivo à conversa; a capacidade do Agent de lê-lo ou compreender a imagem depende de seu acesso a arquivos e de suas capacidades visuais. Veja [Anexos e referências a elementos da tela](../studio-chat/).

## Artis e SceneArtis

- **Artis** é baseado em dados de elementos de negócio e atende a cenários de edição como cartazes, quadros brancos, cartões e organização de recursos.
- **SceneArtis** é voltado a dados de cenas do Galacean Effects e pode ser usado para várias cenas, visualizações em diferentes tamanhos e pré-visualização de animações.

Artis e SceneArtis são modos de tela distintos. O produto integrado escolhe o modo durante a integração, e o anfitrião decide quais ferramentas disponibilizar. Os recursos de cena ou animação do SceneArtis não são controles gerais do modo Artis.

| Tipo de conteúdo | Modo correspondente | O que verificar |
| --- | --- | --- |
| Composição de texto, imagens e elementos de negócio | Artis | Elementos e propriedades de edição disponibilizados pelo anfitrião |
| Cena existente do Galacean Effects | SceneArtis | Disponibilidade de cenas, visualizações por tamanho e controles de reprodução |

Esta tabela ajuda a compreender os modos; ela não implica que o usuário possa alternar entre modos de execução em todos os anfitriões.

## Galacean Effects e Artis

O Galacean Effects fornece renderização em tempo real e execução de cenas como base. Sobre ele, o Artis encapsula edição de elementos, seleção, viewport e operações de histórico adequadas a ferramentas de criação. Criadores editam pela interface do produto anfitrião; consulte a [referência para desenvolvedores](../canvas-agent/) e a documentação da API para dados de cena e integração.

![Camadas do runtime da tela](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/L0n1QZmxf9kAAAAAQCAAAAgADuimAQFr/original)

> Camadas do runtime da tela

## Usar a tela no Agent Studio

A tela do Agent Studio fica ao lado da conversa com o agente no espaço de trabalho do projeto. Quando a tela estiver pronta:

1. Use a ferramenta de seleção da barra lateral esquerda para selecionar elementos; alterne para a ferramenta de mão para mover o viewport.
2. Crie uma prancheta ou texto na barra lateral esquerda, ou abra “Adicionar” para importar imagens, vídeos ou animações.
3. Após selecionar elementos, use a barra flutuante ou o menu de contexto para editar, agrupar, alterar a hierarquia, adicionar à conversa ou exportar.
4. Use os controles da tela para desfazer, refazer, ajustar o zoom, enquadrar a tela, focar a seleção ou aplicar layout automático.

As operações disponíveis dependem da seleção. A tela fica temporariamente bloqueada enquanto o Agent aplica uma proposta; após a conclusão, confira o resultado antes de continuar.

## Continue lendo

- [Editar e organizar a composição](../canvas-editing/)
- [Viewport, histórico e atalhos](../canvas-viewport/)
- [Cenas e pré-visualização](../canvas-scenes/)
