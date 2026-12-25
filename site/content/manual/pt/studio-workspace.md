# Espaço de Trabalho, Serviços e Projetos

Os projetos ficam no serviço atualmente conectado. Um serviço local salva os arquivos no seu computador; um serviço remoto salva-os no ambiente do operador. Mudar de serviço altera os projetos e agentes disponíveis. Projetos com o mesmo nome em serviços diferentes são independentes.

## Conectar o agente local à página online

[Artis Connect](../artis-connect/) liga o Studio online ao seu agente local. Mantenha o terminal aberto e reutilize o diretório de dados ao voltar a conectar.

## Reutilizar arquivos numa nova conversa

No mesmo projeto, peça «Use o logotipo de ontem no cabeçalho da página». Agentes com ferramentas de projeto encontram materiais e obras salvas pelo nome. Havendo várias versões, indique o arquivo original ou referencie o cartão da tela.

Duas janelas da mesma conversa compartilham o espaço de trabalho. Conversas diferentes mantêm rascunhos próprios e compartilham obras salvas. Espaços inativos podem parar e reiniciar no próximo acesso a arquivos. Ambientes remotos podem expirar; confirme sempre que a obra ficou salva.

## Configuração de Serviço e Modelo

| Objetivo | Requisito |
| --- | --- |
| Conversar ou editar a tela | Agente autenticado ou provedor de API configurado |
| [Criar ou editar arquivos de página](../studio-file-works/) | Agente com acesso a arquivos, como Codex local. API Providers não leem nem gravam arquivos do projeto diretamente |
| Gerar imagens, vídeo ou áudio | Serviço de mídia separado e ID de modelo para esse tipo de saída |

Se a lista de modelos estiver vazia, confira a chave de API, a Base URL e as permissões, ou informe um ID manualmente. Mantenha as chaves nas configurações. Se o agente local não aparecer, confirme que ele funciona no terminal com a sessão iniciada e repita a detecção. Veja as [perguntas frequentes](../faq/).

## Enviar arquivos do projeto

Carregue até 8 arquivos de cada vez, com um máximo de 100 MiB por arquivo. Carregar na tela cria cartões; referenciá-los na conversa envia-os com a mensagem. Repita apenas os carregamentos incompletos. Remover um cartão não apaga imediatamente o original do projeto.

PDF, planilhas, Markdown, texto, modelos e HTML autónomo usam visualizadores compatíveis; outros formatos podem ser baixados. O carregamento não extrai ZIPs nem recolhe arquivos vizinhos. Entregue páginas com vários arquivos como [obras em arquivos](../studio-file-works/).

### Ver modelos 3D

Faça duplo clique no cartão GLB/glTF; arraste para rodar e use a roda para ampliar. A preferência de movimento reduzido inicia animações em pausa. Inclua texturas e buffers referenciados pelo glTF. Mesmo sem dependências ou pré-visualização, o original pode ser baixado.

### Escolher visualizador por formato

Em Configurações → Abrir com, definir `.md` como texto simples mostra o código nos cartões Markdown que seguem a predefinição. Extensões na mesma linha, como `.htm` e `.html`, compartilham a escolha. Repor todas as predefinições também afeta formatos fora dos resultados de pesquisa.

Estas preferências sincronizam entre abas da mesma origem no mesmo navegador. Não alteram os originais, as escolhas de colegas ou as imagens nativas da tela.

### Instalar um visualizador e mudar um cartão

Escolha um arquivo ou URL em Configurações → Plugins → Instalar plugin. Ative-o para usar o leitor nos navegadores conectados ao serviço.

Use Markdown Outline num de dois cartões Markdown e mantenha o texto integral no outro. Seguir predefinição remove a escolha individual. Desativar mantém as escolhas; desinstalar apaga-as.

## Idioma de Exibição, Tema e Notificações

O navegador salva essas preferências. Mudanças de idioma sincronizam entre abas da mesma origem e preservam rascunhos, tarefas em execução e texto existente. Novas tarefas usam o idioma de exibição, salvo quando você define outro para a conversa ou o resultado. O árabe muda a direção da interface e mantém as coordenadas da tela.

Notificações na área de trabalho exigem permissão do navegador. Configurações → Geral também mostra o diretório local de dados do projeto.

## Criar e Gerenciar Projetos

Enviar um pedido na página inicial cria um projeto. Se o envio de um anexo falhar, confira se o projeto já existe antes de tentar de novo. Conversas do mesmo projeto compartilham a tela e os materiais. Crie um projeto para começar com a tela vazia. Confira o nome antes de excluir.

## Criar Skills do espaço de trabalho

Peça ao agente para empacotar regras de atas ou escrita de marca como Skill instalável. Depois de ativado, aplica-se a todos os usuários do serviço. Para testar num só projeto, forneça as regras na conversa atual. Consulte [Plugins, slides e Skills](../studio-plugins/).

## Editar em Várias Janelas

Janelas do mesmo projeto compartilham o conteúdo da tela. Cada uma mantém seleção, viewport e histórico de desfazer próprios. Veja [colaboração entre janelas](../studio-collaboration/).

Para executar a partir do código ou publicar o Studio, veja o [guia de desenvolvimento](https://github.com/galacean/artis/blob/HEAD/docs/developing.md).
