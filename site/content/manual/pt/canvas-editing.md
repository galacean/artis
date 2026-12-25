# Editar e organizar a composição

Os elementos editáveis e as ferramentas da tela dependem da configuração de integração do produto anfitrião. O fluxo do Agent Studio é descrito abaixo; em outros anfitriões, siga as mesmas etapas de seleção, ajuste e revisão com as ferramentas disponíveis.

## Seleção e transformação

Clique em um elemento na tela para selecioná-lo e arraste para movê-lo. No Agent Studio, as alças de redimensionamento e rotação aparecem de acordo com o tipo de elemento e o estado da ferramenta; ao selecionar vários elementos, você pode ajustá-los juntos. Confira a caixa de seleção antes de arrastar para não incluir elementos próximos por engano.

No Agent Studio, ao selecionar um único texto, imagem ou prancheta, a barra flutuante exibe os controles correspondentes ao tipo; campos numéricos são enviados ao confirmar ou sair do campo. Depois de alterar posição, tamanho ou conteúdo no painel de propriedades, confira se a tela foi atualizada.

## Interagir com cartões HTML

Clique duas vezes em um cartão HTML interativo para usar seus botões, campos e links; clique em uma área vazia da tela ou em “Sair da interação” para voltar à tela. Para modificar o conteúdo da página, selecione o trabalho e abra “Editar arquivos do trabalho” na barra flutuante, ou peça ao Agent que faça a alteração.

## Adicionar e organizar elementos

No Agent Studio, a barra lateral esquerda permite criar texto ou pranchetas; o menu “Adicionar” permite enviar imagens, vídeos ou animações. Também é possível arrastar imagens/vídeos locais para a tela. Na importação, o novo elemento é colocado perto do ponto de soltura e selecionado; vários arquivos são posicionados de forma escalonada. Aguarde o carregamento dos recursos antes de continuar os ajustes.

Quando um recurso falha ao carregar, o Agent Studio mostra um estado de erro no elemento da tela. Verifique o formato, o arquivo e o acesso à rede; depois, siga as instruções da interface para tentar novamente ou reimportar.

## Controles específicos de objetos

- **Texto**: permite definir fonte, tamanho, peso, alinhamento, cor e contorno. Após trocar a fonte, aguarde o carregamento e confira a composição final.
- **Prancheta**: o Agent Studio permite alternar entre layout automático e livre; no layout livre, é possível editar largura e altura. Dimensões inválidas não são aplicadas, e o controle retorna ao valor anterior.
- **Imagem**: selecione a imagem, ajuste a área com a ferramenta de recorte e confirme a aplicação. A expansão de imagem exige um modelo compatível configurado nas configurações de mídia; após a configuração, a opção fica disponível.
- **Contêineres e grupos**: ao selecionar uma prancheta, um grupo ou um contêiner de animação, o Agent Studio exibe a hierarquia dos elementos filhos; é possível recolher nós da árvore, alternar a visibilidade ou selecionar elementos filhos. Itens gerados em tempo de execução não podem ser selecionados diretamente.

Se a barra de ferramentas do objeto não mostrar uma operação esperada, confirme que o objeto selecionado é compatível e que o serviço ou modelo necessário está disponível.

## Copiar e colar

No Agent Studio, quando a tela está em foco, é possível copiar e colar os elementos selecionados ou usar essas ações no menu de contexto. Enquanto um campo de texto está sendo editado, os atalhos atuam sobre o texto, não sobre a tela. A colagem de arquivos externos aceita apenas tipos de recursos reconhecidos pelo produto.

## Organizar layout e hierarquia

As funções de alinhamento e distribuição ajudam a organizar vários elementos de forma consistente; as operações de hierarquia controlam sua ordem de sobreposição. A barra de seleção múltipla do Agent Studio oferece agrupamento, alinhamento, distribuição e layout inteligente; pranchetas, grupos e contêineres de animação oferecem um painel de hierarquia dos filhos. Confira a seleção antes de agir, especialmente ao excluir, agrupar ou ajustar vários elementos.

No Agent Studio, clique com o botão direito na seleção para acessar ações como copiar, colar, agrupar, desagrupar, alterar a hierarquia, focar a seleção e exportar. Com vários elementos selecionados, a barra flutuante oferece agrupamento, alinhamento, distribuição e layout inteligente; comandos incompatíveis com a seleção atual ficam desabilitados ou ocultos.

## Próximos passos

Consulte [Viewport, histórico e atalhos](../canvas-viewport/) para saber mais sobre zoom, desfazer e refazer; consulte [Cenas e pré-visualização](../canvas-scenes/) para conhecer os limites dos recursos do SceneArtis.

## Alternar entre edição manual e com o Agent

No Studio, uma imagem gerada pode servir como visual principal, ao qual você adiciona textos, pranchetas e outros elementos independentes; o conteúdo dentro de um bitmap não é automaticamente dividido em objetos editáveis. Selecione o alvo, adicione-o à conversa e explique o que deve mudar e o que deve ser preservado; após a execução, continue os ajustes manualmente.

![Pôster gerado na tela em inglês](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/cWnDTaEKoTAAAAAAQWAAAAgADuimAQFr/original)

> Pôster gerado na tela em inglês

Uma caixa de seleção independente indica texto editável separadamente. Ao selecionar uma imagem e abrir Recortar, aparecem grade, dimensões e ação de recorte. Confira a área preservada antes de aplicar.

![Grade, dimensões e ação de recorte da imagem](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/FGBPRZqp0_8AAAAAQOAAAAgADuimAQFr/original)

> Grade, dimensões e ação de recorte da imagem

Organizar o layout manualmente e gerar recursos são operações distintas; o recorte não gera uma nova imagem, enquanto a expansão depende de recursos de mídia. Veja o fluxo completo em [Exemplo prático](../studio-quickstart/) e [Reutilização de mídia](../studio-media/).
