# Na prática: da ideia ao trabalho pronto para entrega

Crie um cartaz editável e um protótipo de inscrição para a oficina criativa Luma. Para entregar o código-fonte de uma página que possa continuar sendo modificada, consulte [Exemplo de trabalho com arquivos](../studio-file-works/).

## 1. Prepare o ambiente de trabalho

O modelo de conversa e o serviço de imagens do [ambiente de trabalho](../studio-workspace/) são configurados separadamente. Sem um serviço de imagens, você pode usar uma imagem local para o exercício. Insira a API key apenas nas configurações.

## 2. Crie um projeto e discuta a direção

Primeiro, peça ao Agent para confirmar a direção do design.

```text
为 Luma 创作工作坊设计一张竖版活动海报。
主题是“把灵感变成作品”，面向初次尝试 AI 创作的人。
先讨论视觉方向，用问题卡确认缺少的关键需求，再生成素材。
标题和说明文字需要在画布上单独编辑。
```

O visual principal, o título e a descrição devem ser três elementos independentes. Depois que o texto é incorporado ao bitmap, não pode ser editado separadamente como camada de texto.

## 3. Complete e confirme os requisitos criativos

Por exemplo, peça uma imagem principal vertical e clara, com espaço para o título na parte superior e sem texto dentro da imagem. Antes de gerar, confira a quantidade e os textos que devem ser preservados. Se os requisitos estiverem claros, o Agent pode executar diretamente; para [revisar o plano](../studio-creative/) antes, diga isso na solicitação.

![Cartão de perguntas com opções de imagem, respostas próprias e confirmação](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/SHVlSL3N1NEAAAAAQXAAAAgADuimAQFr/original)

> Cartão de perguntas com opções de imagem, respostas próprias e confirmação

## 4. Transforme o resultado em uma composição editável

Após a geração, confira o cartão do recurso e a tela. Se o visual principal já aparecer na tela, não é preciso adicioná-lo novamente; caso contrário, arraste a imagem para a tela. Geração concluída, adição à tela e salvamento concluído são três estados diferentes.

Coloque o título e a descrição acima da imagem principal. Se a imagem cobrir o texto, confira primeiro a [ordem das camadas](../canvas-editing/).

![Cartão do resultado da imagem gerada e ações seguintes](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/sXeGS528tVMAAAAAQZAAAAgADuimAQFr/original)

> Cartão do resultado da imagem gerada e ações seguintes

![Pôster gerado na tela em inglês](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/cWnDTaEKoTAAAAAAQWAAAAgADuimAQFr/original)

> Pôster gerado na tela em inglês

Uma caixa de seleção e uma barra de texto separadas indicam texto editável individualmente; a imagem principal continua sendo um bitmap. Confira camadas e legibilidade antes de exportar.

Envie o título ao Agent como referência e delimite o alcance da alteração.

```text
把引用的标题向上移动一点，并提高字号。
保持主图、背景和说明文字不变。
```

Alterações que não exigem confirmação são aplicadas automaticamente. Quando for necessário [revisar](../agent-proposals/), confira se a proposta envolve apenas o título.

Uma imagem pode ser recortada pela barra de ferramentas após a seleção; expandi-la exige um serviço de imagens compatível, portanto confira as configurações e a área de expansão antes de agir. Desfazer uma operação na tela não cancela uma solicitação de geração de mídia já enviada. Saiba mais em [Geração e reutilização de mídia](../studio-media/).

## 5. Confira a sincronização e exporte o cartaz

Várias janelas compartilham o conteúdo da tela, enquanto seleção, zoom e histórico de desfazer são independentes.

Antes de fechar ou atualizar, confira o estado de salvamento na barra de título. Se houver reconexão ou falha ao salvar, mantenha a página aberta e siga as instruções; atualizar não preserva edições não sincronizadas.

Selecione o conteúdo a entregar e abra “Exportar seleção”. Escolha o formato e as dimensões da imagem; exporte várias imagens separadamente ou combinadas, conforme necessário. Depois do download, abra o arquivo e confira nitidez e composição. Salvar o projeto preserva o estado editável; exportar a imagem gera o arquivo de entrega. Veja [Salvar, recuperar e exportar](../studio-delivery/).

## 6. Crie um protótipo de inscrição para o mesmo evento

Inicie uma nova conversa no mesmo projeto e discuta os requisitos com o Agent geral:

```text
为 Luma 创作工作坊制作桌面端报名页面，包含活动介绍、课程安排和报名表单。
先确认设计方向与图片策略，再生成交互原型。
表单仅用于演示，不连接真实报名服务。
```

As preferências de design de UI permitem especificar o dispositivo e a especificação de design. O viewport padrão para desktop é 1440×900; para celular, 390×844.

Confira o layout e as interações e veja se o artefato já está na tela. Para outra proposta, referencie o protótipo, descreva as mudanças e especifique atualizar o original ou criar uma alternativa. Confira nomes e menus de versão. Pré-visualizar uma versão histórica não troca a versão montada na tela.

![Controles de UI Design para protótipo, desktop e sistema de design](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/pDSETYLJ5NsAAAAAQEAAAAgADuimAQFr/original)

> Controles de UI Design para protótipo, desktop e sistema de design

![Sistemas de design integrados e prévia do Artis Standard](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/IRFTT6K0SykAAAAAQJAAAAgADuimAQFr/original)

> Sistemas de design integrados e prévia do Artis Standard

![Protótipo de inscrição exibido na tela](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/PhOBSpMHDV4AAAAAQXAAAAgADuimAQFr/original)

> Protótipo de inscrição exibido na tela

![Cartão do artefato mostrando v1 e Adicionado à tela](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/idcUQKXBJtUAAAAAQHAAAAgADuimAQFr/original)

> Cartão do artefato mostrando v1 e Adicionado à tela

Após exportar HTML ou ZIP, confira a página e os recursos descompactados. As interações de exemplo do protótipo não significam que ele esteja conectado a um backend de negócios. Para os usos distintos de peças visuais e especificações de design, veja [Protótipos de UI, peças visuais e especificações de design](../studio-ui-design/).

![Opções de protótipo HTML em Exportar seleção](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/pH1tQKk_Kq8AAAAAQNAAAAgADuimAQFr/original)

> Opções de protótipo HTML em Exportar seleção

Continue em [Consultoria criativa](../studio-creative/) e [Colaboração em várias janelas](../studio-collaboration/); em caso de dúvidas, consulte [Perguntas frequentes](../faq/).
