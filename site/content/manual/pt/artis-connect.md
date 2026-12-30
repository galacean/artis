# Conectar o agente local com Artis Connect

Após o pareamento, o Studio pode acessar a projetos locais e iniciar tarefas. Use apenas sites de confiança. Os projetos e arquivos ficam no computador; o agente pode enviar pedidos e arquivos relevantes ao serviço de modelos e consumir a quota da sua conta.

## Primeira conexão

1. Execute `node -v` e confirme a versão 24 ou superior. Com nvm, execute primeiro `nvm use 24`. Verifique que consegue usar o agente com sessão iniciada no mesmo terminal.
2. Abra o Artis App e copie o comando. O site oficial usa `npx @galacean/artis-connect` para a versão estável do npm. Se houver `@beta`, `@alpha` ou `--app-url`, mantenha o canal e o endereço completo com as aspas.
3. Escolha o diretório de execução na tabela. Mantenha o terminal aberto, confira o site na nova aba e autorize o acesso à rede local quando o navegador pedir.

| Início do comando | Onde executar |
| --- | --- |
| `pnpm app:connect` | Na raiz do repositório Artis. Requer pnpm 10+. Na primeira utilização, execute `pnpm install --frozen-lockfile`. Os artefatos em falta são compilados automaticamente, sem criar um link global. |
| `npx` | Execute em qualquer pasta, sem clonar o repositório nem instalar o Artis globalmente. Confira o nome do pacote antes de confirmar o primeiro download pelo npm. |

Se o projeto usar uma versão antiga, use uma pasta vazia ou escolha a versão estável com `npx @galacean/artis-connect@latest`. Mantenha `--app-url` em sites próprios.

### Conectar sem npx · `npx: command not found`

Se `node -v` indicar a versão 24 ou superior e `npm -v` exibir uma versão, troque apenas o `npx` inicial do comando copiado por `npm exec --`. Para a versão estável oficial, execute o comando a seguir.

```sh
npm exec -- @galacean/artis-connect
```

Mantenha os dois hífens `--` para que o npm passe os argumentos ao Connect. Para versões de teste ou sites próprios, preserve a tag da versão, `--app-url` e o endereço completo com as aspas.

Se o Node.js for antigo ou o npm estiver ausente, [instale o Node.js 24 ou superior](https://nodejs.org/en/download), reabra o terminal e execute `node -v` e `npx --version`.

## Verificar com uma alteração real

A conversa e a tela de demonstração ficam na página inicial. O botão da demonstração abre o Studio para você escrever seu próprio pedido.

Em um novo projeto, anexe uma imagem e peça ao agente que a coloque no canvas como imagem principal e adicione o título “Primavera” em verde. Recarregue a página e confira se você consegue mover a imagem e o título separadamente.

Para testar a [confirmação da substituição](../agent-proposals/), anexe uma imagem e peça: «Substitua a imagem principal pelo anexo, mantendo a posição e o ângulo.» Aceitar deve mostrar a nova imagem sem mudar o número de camadas; rejeitar deve manter a original.

## Salvar, fazer backup e transferir projetos

O Connect cria a pasta de dados na primeira execução e mostra o caminho em `Project data directory` no terminal. A opção `--data-dir` tem prioridade sobre `ARTIS_CONNECT_DATA_DIR`. Sem essas opções, a CLI usa os caminhos abaixo.

- macOS · `~/Library/Application Support/Artis`
- Windows · `%LOCALAPPDATA%\Artis`
- Linux · `$XDG_DATA_HOME/artis`

No Linux, o padrão é `~/.local/share/artis` quando `XDG_DATA_HOME` não está definido. Limpar o cache do npm preserva os projetos na pasta padrão.

Pressione Ctrl+C no terminal original e aguarde o encerramento do Connect. Copie toda a pasta de dados para um local seguro. Para restaurar, copie o backup para uma pasta nova e acrescente `--data-dir "/path/to/restored-copy"` ao comando original com o caminho real. Mantenha o original até conferir os projetos e recursos.

### Se o Connect não abrir os dados

Ao reconhecer dados de uma versão preliminar compatível, o Connect mostra a pasta e o número de projetos. Digite `y` para mover os dados para uma pasta de backup ao lado da original. O terminal mostra o caminho. Os projetos antigos ficam no backup. Pressione Enter ou Ctrl+C para cancelar sem mover nada.

Com `--json` ou em um terminal não interativo, não há backup automático. Para testar em separado, use `--data-dir "./artis-new"` com uma pasta nova e vazia. Se a versão for desconhecida, verifique as atualizações ou use a versão original. Proteja o backup, pois ele pode conter credenciais.

## Desconectar e voltar a conectar

- **Projeto em falta**: confira `Project data directory` no terminal e reutilize o mesmo `--data-dir`. Ctrl+C termina o serviço sem eliminar os projetos salvos.
- **A página não abre**: use o link de pareamento do terminal. É de utilização única, expira em 5 minutos e não deve ser compartilhada. A autorização do navegador dura 8 horas por predefinição e termina quando o serviço para. Execute o comando novamente para obter outro link.
- **Agente em falta**: confirme a instalação e a sessão iniciada e repita a detecção em Configurações → Modelos e fornecedores.
