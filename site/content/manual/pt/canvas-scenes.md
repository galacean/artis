# Cenas e Pré-visualização

A pré-visualização de cenas e animações são recursos do SceneArtis, não ferramentas gerais do modo de item de negócio do Artis. Use o fluxo de trabalho abaixo quando o host integrar o SceneArtis e expuser seus controles de cena.

## Artis e SceneArtis

O modo regular do Artis é centrado em itens de negócio para edição direta de composição. O SceneArtis trabalha com cenas do Galacean Effects e pode oferecer suporte a fluxos de trabalho como alternância de cenas, visualização de múltiplos tamanhos de viewport e pré-visualização de animação.

## Verifique Antes de Começar

- O produto atual usa o modo SceneArtis?
- Ele fornece controles para alternar cenas ou tamanhos de viewport?
- Os controles de reprodução, pausa ou pré-visualização estão disponíveis?
- É possível continuar editando enquanto a pré-visualização está ativa?

## Revise a Pré-visualização

Após entrar na pré-visualização, confirme a cena ativa, o tamanho do viewport e o estado de reprodução. Verifique se a animação é concluída, se os itens não são cortados e se os layouts permanecem corretos entre as variantes de viewport. Se o conteúdo não mudar após alternar as cenas, aguarde a conclusão da alternância e inspecione a visualização novamente.

Se esses controles estiverem ausentes, o host não integrou ou não expôs os controles do SceneArtis; isso não indica uma falha na tela. Os formatos de arquivo de cena e a integração pertencem à documentação do desenvolvedor; consulte os guias de API e integração.

## Se o Seu Produto Fornecer Esses Controles

1. Escolha uma cena na lista de cenas do host.
2. Selecione o tamanho da tela ou a visualização que deseja inspecionar.
3. Use os controles de reprodução para revisar a animação e observar alterações nos itens ou na linha do tempo.
4. Pare a pré-visualização antes de editar. Se a edição estiver desabilitada durante a reprodução, volte ao modo de edição conforme solicitado.

Salve as edições atuais antes de alternar cenas ou tamanhos. O produto host define a persistência do estado da cena e o comportamento de alternância.
