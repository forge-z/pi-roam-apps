# Pi Fallback

[English](README.md) · v0.2.5 · Pi Roam 1.12.0 · [Instalação](SKILL.md)

## Desativar o Fallback em um chat ou projeto

Basta instalar uma vez. Chats novos e existentes herdam **Fallback access** de Global. No Pi 1.12, use **Disable here** explicitamente. O controle **Inherit things** não desativa esse acesso protegido por administrador. Esse acesso não ativa a troca de modelo. Antes de desativar, aguarde o fim do trabalho, use **Pause fallback** e escolha um modelo comum em cada chat afetado que usa Auto. Nas configurações do chat ou projeto, o dono pode selecionar **Fallback access → Disable here**. Isso inclui bots do mesmo chat e chats dentro do projeto. Para restaurar, use **Disabled here → Fallback access → Enable** no mesmo local.

O painel, a configuração, a recuperação manual e novas chamadas do Auto aos **dois** modelos ficam bloqueados ali. O modelo virtual pode continuar na lista. Se o Auto ficar selecionado, o pedido falha em vez de trocar de modelo por conta própria. Desativar não cancela pedidos já enviados, não altera a seleção nem apaga o par salvo, os agentes arquivados ou a autorização. Restaurar o acesso pode reativar uma rota já autorizada.

## Troca automática · Prévia (desativada por padrão)

É um provedor virtual de texto. Ele troca o modelo dentro do mesmo turno, sem outro agente trabalhando em paralelo, alteração no núcleo, cópia de credenciais, chamadas de IA em segundo plano, comandos no Telegram ou agendamentos. Somente o dono pode configurar a troca em uma sessão privada.

1. Sem tarefas em andamento, escolha o modelo principal e o nível de raciocínio. Abra **Tools → Fallback** (ou **Fallback** diretamente). Escolha a reserva e confira **Prepare pair**. Os dois modelos precisam estar disponíveis para o agente e ter pelo menos 128 mil tokens de contexto. Nesta prévia, o par é fixo por sessão.
2. A preparação cria um provedor na sessão e dois registros de subagentes vazios e arquivados (`fallback-pin-…`). O Pi Roam 1.12 só carrega os modelos indicados nas configurações nativas. Esses registros mantêm as seleções, sem mensagens, cópia de conversa, ferramentas ou tarefas. Deixe-os arquivados. Preparar o par não troca o modelo principal nem habilita a automação. Se houver interrupção, confira o que foi criado antes de tentar de novo.
3. Selecione **Pi Fallback • Auto** no seletor principal. Isso muda o padrão da sessão, inclusive para novas conversas. Atualize o painel. **Review & enable** autoriza de forma persistente o envio da conversa, inclusive contexto de memória e resultados de ferramentas, ao reserva, que poderá usar as mesmas ferramentas. Ambos podem cobrar. O preço zero do seletor virtual não significa gratuidade. A rota usa 128 mil tokens de contexto, até 8.192 de saída e o esforço original ajustado ao suporte de cada modelo. Sem imagens ou requisições diferidas.
4. **Pause fallback** impede novas trocas, mas não desfaz chamadas já feitas. Selecione o modelo normal para sair da rota. Pause e volte ao modelo normal antes de mudar contas, compartilhar a sessão, remover ou atualizar. Trocar de modelo não revoga a autorização. O provedor e os registros arquivados não são excluídos automaticamente.

A troca automática só vale para novos pedidos individuais do dono na conversa principal privada. No Pi Telegram, tanto a troca automática quanto a recuperação manual exigem uma única mensagem de texto simples com a identificação do dono e os metadados do pedido correspondente. O bot só marca o texto como sendo do dono se a configuração `memory:true` estiver ativa, seja explícita ou herdada do padrão da conta. Essa marcação não autoriza a captura de memória.

A troca exige sinal explícito de limite sem saída parcial. O reserva segue até o fim daquele turno no worker atual; o próximo pedido começa pelo principal. Recarregar perde o estado da troca em andamento. Compactação, Cron, Goals e subagentes não usam o reserva. Um erro 429 genérico, demora, cobrança, cancelamento ou aviso ambíguo do ChatGPT não basta. Alguns provedores ocultam o código real: **nem todo limite de assinatura é detectável**.

O worker confere o pedido original e até 200 entradas do turno. Histórico ambíguo, ferramentas pendentes ou com erro impedem a troca. O plugin não reenvia o pedido e rejeita chamadas idênticas do reserva ou com identificador repetido. Isso não garante execução única: argumentos diferentes podem produzir o mesmo efeito. Mantenha aprovações independentes para operações importantes. Se a rota ou o reserva falhar, confira a conversa e os resultados externos antes de continuar.

## Recuperação manual da resposta
Recupere **a resposta**, sem retomar a execução automática da tarefa. Em uma sessão privada do dono, abra **Tools → Fallback** (ou **Fallback** diretamente). Esta opção não altera seu modelo.

1. Confira o que ficou pendente na conversa principal. Não reenvie o pedido. Verifique qualquer operação externa de resultado incerto.
2. Escolha outro modelo, com ID diferente, no seletor normal da conversa principal. Isso também muda o padrão da sessão para trabalhos futuros. Evite outras tarefas e alterações simultâneas.
3. Clique em **Refresh**. Confira o provedor e o modelo. **Review & continue** pede autorização para compartilhar o contexto, inclusive resultados das ferramentas, com esse provedor. Pode haver cobrança.
4. Veja a resposta na conversa principal e volte ao modelo anterior manualmente. Confira o que realmente foi executado antes de solicitar os próximos passos.

O `continue` nativo não cria outra mensagem de entrada. Exige uma única entrada do dono ou texto individual do Pi Telegram com identificação do dono e do pedido correspondente. Exclui Cron, Goals, filas, rodadas de ferramentas ambíguas e outros plugins. Analisa no máximo as 200 entradas mais recentes. Aceita sinais explícitos como `usage_limit_reached` e `Monthly usage limit reached`, não erros genéricos de taxa, cobrança, cancelamento ou avisos ambíguos do ChatGPT. Muitos erros de provedor não se qualificam.

O worker confere a falha, os resultados gravados, a conversa ociosa e o modelo aplicado na transação de retomada. Um marcador local guarda o número da retomada e o resumo criptográfico do destino. Mantenha o plugin instalado e ativo durante a recuperação. Pedidos de ferramenta são bloqueados e encerram a rodada; a resposta não é garantida. As regras nativas de novas tentativas e compactação continuam valendo.

Testes: `node --test *.test.mjs` com os simuladores do Pi Roam e o Pi Tasks da pasta vizinha. Não exige contas de provedores. Pi Tasks não é dependência de execução.
