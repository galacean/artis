# Conectar o agente local com Artis Connect

Após o pareamento, o Studio pode acessar a projetos locais e iniciar tarefas. Use apenas sites de confiança. Os projetos e arquivos ficam no computador; o agente pode enviar pedidos e arquivos relevantes ao serviço de modelos e consumir a quota da sua conta.

## Primeira conexão

1. Execute `node -v` e confirme a versão 24 ou superior. Com nvm, execute primeiro `nvm use 24`. Verifique que consegue usar o agente com sessão iniciada no mesmo terminal.
2. Abra a Artis App no site e copie o comando. Preserve o endereço completo e as aspas depois de `--app-url`. O endereço inclui o caminho de publicação e a porta.
3. Escolha o diretório de execução na tabela. Mantenha o terminal aberto, confira o site na nova aba e autorize o acesso à rede local quando o navegador pedir.

| Início do comando | Onde executar |
| --- | --- |
| `pnpm app:connect` | Na raiz do repositório Artis. Requer pnpm 10+. Na primeira utilização, execute `pnpm install --frozen-lockfile`. Os artefatos em falta são compilados automaticamente, sem criar um link global. |
| `npx` | Execute o comando completo em qualquer diretório. O npx obtém a versão publicada indicada pelo site; não precisa do código-fonte. |

A mesma compilação usa o mesmo início de comando na pré-visualização local e em HTTPS. Ao voltar a conectar, copie novamente o comando da página atual. Se usou `--data-dir`, acrescente o argumento do diretório original no fim.

## Verificar com uma alteração real

A conversa e a tela de demonstração ficam na página inicial. O botão da demonstração abre o Studio para você escrever seu próprio pedido.

Em um novo projeto, anexe uma imagem e peça ao agente que a coloque no canvas como imagem principal e adicione o título “Primavera” em verde. Recarregue a página e confira se você consegue mover a imagem e o título separadamente.

Para testar a [confirmação da substituição](../agent-proposals/), anexe uma imagem e peça: «Substitua a imagem principal pelo anexo, mantendo a posição e o ângulo.» Aceitar deve mostrar a nova imagem sem mudar o número de camadas; rejeitar deve manter a original.

## Desconectar e voltar a conectar

- **Projeto em falta**: confira `Project data directory` no terminal e reutilize o mesmo `--data-dir`. Ctrl+C termina o serviço sem eliminar os projetos salvos.
- **A página não abre**: use o link de pareamento do terminal. É de utilização única, expira em 5 minutos e não deve ser compartilhada. A autorização do navegador dura 8 horas por predefinição e termina quando o serviço para. Execute o comando novamente para obter outro link.
- **Agente em falta**: confirme a instalação e a sessão iniciada e repita a detecção em Configurações → Modelos e fornecedores.
