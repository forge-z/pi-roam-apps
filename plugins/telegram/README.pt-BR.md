[English](README.md) · Português

# Pi Telegram 0.32.1

Continue a conversa principal de uma sessão do Pi Roam pelo Telegram. Um bot exclusivo por sessão e um usuário autorizado por bot. Texto por padrão em chat privado. Não exige domínio público: usa long polling, sem remover webhooks existentes.

Com Pi Scheduler 0.14.0 instalado, peça lembretes em linguagem natural.

## Configurar no Linux (Pi Roam 1.12.0)

1. Instale a pasta `plugins/telegram` pelo gerenciador de plugins e confira se `forge.telegram` está ativo. Escolha uma sessão de confiança, com modelo funcionando e apenas as ferramentas necessárias.
2. Crie um bot exclusivo no @BotFather. Confirme seu ID numérico do Telegram, seu ID de pessoa no Pi e o ID da sessão. Use seus próprios IDs; não confunda a sessão com o projeto.
3. Em um terminal privado dentro do container, como usuário do Pi, entre na pasta do plugin e substitua os identificadores no comando abaixo. Ajuste o diretório se não usar a instância padrão.

```bash
bash configure.sh "$HOME/.local/share/pi/pis/default" ID_SESSAO ID_PESSOA ID_TELEGRAM
```

Digite o token **somente no prompt oculto**, nunca no chat ou no comando. Para usar um tópico já existente, informe seu ID numérico como quinto argumento. Sem ele, o bot aceita apenas mensagens sem tópico. Se necessário, indique o executável Node pela variável `PI_NODE`.

4. Aguarde dez segundos e envie `/start` ao bot. Isso confirma o Telegram, não o acesso à sessão. Feche as abas dessa conversa e envie uma pergunta pelo Telegram. Confirme que a resposta chegou. Abra a sessão no Pi Roam e repita o teste: abrir a sessão não muda o som das respostas no Telegram. Só o modo silencioso (`/quiet` ou menu) e os horários de silêncio configurados fazem o bot enviar respostas normais sem som. Mensagens iniciadas no navegador não são espelhadas.

## Cuidados e limites

- Quem controla a conta Telegram vinculada pode interagir com as ferramentas da sessão. A mensagem é identificada como entrada do plugin. O Pi verifica se a pessoa configurada pode ler e enviar. Não há login adicional pelo Telegram. Bots não usam criptografia de ponta a ponta.
- O token fica em texto simples em `server/forge-telegram/bots.json` dentro dos dados do Pi, com modo 0600. Proteja o volume e os backups: processos e agentes com acesso aos arquivos do mesmo usuário podem ler o token. Não use em ambiente compartilhado sem isolamento. Desative o plugin apenas para desconectar todos os bots. A configuração é relida a cada cinco segundos. Revogue tokens expostos pelo BotFather.
- Até 32 pares distintos. Não aceita grupos, encaminhamentos ou aprovação de permissões do agente. O dono pode ativar propostas de Crons com IA pelos botões próprios. Processa uma mensagem por vez por bot e espera até 60 minutos. Ao reiniciar, usa o estado salvo e depende da retenção de mensagens no Telegram. Prioriza não duplicar notificações: uma falha no envio pode perder a notificação. Confira o histórico do Pi. Erro 409: verifique webhook ou outra instância. Erro 401: verifique o token.
- Testes: `node --test *.test.mjs` com o pacote Pi Roam correspondente. A API do Telegram e o modelo são simulados nos testes. A validação com um bot real é feita no passo 4.

## Pausar apenas um bot · 0.26.1

Em **Settings → Telegram access → Disable here** na sessão do bot ou no projeto, pause os vínculos locais. Para reativar, use **Disabled here → Enable** no mesmo lugar. Espere o bot ficar livre antes de pausar. A mudança vale na próxima verificação, em geral em até cinco segundos. **Não envie comandos durante a pausa**: mensagens retidas podem ser executadas na volta.

**Opcional: bloqueio no servidor.** Se o vínculo estiver desativado no arquivo, **Enable** não anula essa escolha. Se você é o dono, espere o bot ficar livre. Em um terminal privado, adicione `"disabled": true` **só ao vínculo desejado** em `bots.json` (na lista antiga ou em um item de `bots`, nunca em `defaults`). Preserve os IDs, o tópico, o token ou a referência ao segredo e as demais opções. Salve de forma atômica, com o usuário do serviço e modo 0600. Para retomar, remova o campo ou use `false`. A mudança vale na próxima leitura, em geral em até cinco segundos. Não precisa reiniciar nem refazer o vínculo.

- Durante a pausa, o bot não consulta o Telegram, não oferece integrações nem reserva tarefas do Scheduler. Os demais bots sem alterações continuam conectados. O vínculo pausado ainda reserva o bot e a sessão. Configuração inválida, segredo ausente ou vínculo duplicado interrompe **todos** os bots até a correção. Não volte a versões antigas com vínculos pausados: elas podem ignorar a opção na lista ou recusar o formato de objeto.
- **Pausar não cancela o trabalho.** Execuções e envios iniciados podem terminar. Menus, retornos de subagentes e acompanhamento podem expirar. A pausa não apaga agendamentos, autorizações nem registros. Para suspender um agendamento, confira antes **Tools → Crons**. Na volta, lembretes atrasados podem chegar, tarefas de IA aprovadas podem rodar e horários perdidos podem expirar.
- O mesmo vínculo retoma do ponto salvo. **Não envie mensagens nem comandos durante a pausa**: o Telegram pode reter entradas ainda não processadas e o Pi pode agir sobre elas na volta. Turnos pendentes podem continuar ou expirar. Respostas com envio já reservado não são reenviadas. Confira o histórico do Pi e dos Crons antes de repetir um pedido. Nunca zere nem restaure um registro antigo de progresso. O Pi Backups preserva a opção, mas recusa registros com turnos pendentes.

## Padrões opcionais para bots privados atuais e futuros · 0.26.0

**Não há migração automática.** A lista antiga continua funcionando. Para ativar, o dono pode editar `bots.json` localmente quando não houver tarefas em andamento. Guarde uma cópia protegida e preserve o usuário do serviço e o modo 0600. Coloque a **lista atual inteira** em `bots`, no formato `{"bots": [...], "defaults": [...]}`. Em `defaults`, adicione uma entrada como esta. Substitua os identificadores pelos valores exatos de um vínculo de confiança, entre aspas:

```json
{
  "person": "PI_PERSON_UUID",
  "user": "TELEGRAM_USER_ID",
  "menu": "complete",
  "progress": false,
  "usage": false,
  "receipts": false,
  "quiet": {"start": 22, "end": 7, "zone": "America/Sao_Paulo"}
}
```

- Escolha apenas as preferências desejadas entre as cinco acima. `"usage":false` dispensa a consulta ao Usage e oculta as cotas no Status. Não muda a interface web nem autentica fontes. **A pessoa no Pi e a conta do Telegram** precisam coincidir, em qualquer sessão ou projeto. O `configure.sh` preserva os dois formatos. Novos bots herdam os valores sem gravá-los no vínculo.
- Cada campo do bot prevalece, inclusive `false`. Exemplo: `"menu":"essential", "receipts":true, "quiet":false` em um bot mostra só `/menu`, permite a reação de recebimento e dispensa o horário herdado, sem mudar a regra de progresso. Um horário local substitui o intervalo inteiro. O comando `/quiet` continua valendo. Remova o campo do bot para voltar a herdar ou a entrada de `defaults` para deixar de compartilhar. Sem as duas opções, o menu é essencial, o progresso e as reações de recebimento ficam ativos e não há horário de silêncio.
- `defaults` não aceita credenciais, sessão, tópico, anexos, memória, retornos de subagentes, atualizações públicas ou permissões. As regras e autorizações continuam separadas. Valores inválidos, campos desconhecidos no formato de objeto ou entradas repetidas para o mesmo par pausam todos os bots. Limites: 32 contas, 32 bots e 64 KiB no total. Salve de forma atômica. Use o Pi Backups 0.3.0 ou mais recente com esse formato. Antes de voltar a uma versão antiga, revise as preferências e retome a lista sem `quiet:false`.

## Digitando e reações

👀 significa que o Pi recebeu a mensagem, não que a tarefa deu certo. O bot tenta uma vez na primeira verificação pendente, na última mensagem de um lote. Uma reação final pode substituí-la. Não envia esse sinal no mudo, em horário silencioso, para reações, em retomadas de envios já registrados nem em respostas imediatas. Use `"receipts":false` para desligar apenas esse indicador. Se a reação falhar, a resposta segue normalmente.

O indicador de digitação é renovado a cada quatro segundos enquanto o agente trabalha. Respostas curtas como `ok`, `entendi`, `beleza` e emojis isolados podem virar uma reação nativa. Um emoji sozinho na primeira linha também pode acompanhar texto. Perguntas e pedidos explícitos comuns de resposta literal mantêm o texto. Se a reação falhar, a mensagem original é enviada.

Quando a API do Telegram entregar eventos de reação, um emoji novo da pessoa autorizada em uma resposta recente pode iniciar um turno. O plugin guarda em memória até 512 referências por bot, com trechos de até 160 caracteres, até o reinício. Ignora remoções, outras pessoas e mensagens desconhecidas. O recebimento de reações em chats privados depende do Telegram.

## Conversa (0.2)

As respostas são enviadas sem citar a mensagem de origem. Respostas curtas usam negrito, código em linha e blocos de código nativos. Acima de 4.000 unidades UTF-16 o texto é dividido sem formatação. O bot pula blocos compostos só de espaços ou quebras de linha. Quando disponível, o `/file` preserva o texto original. Se o Telegram rejeitar a formatação (400), o bot tenta novamente em texto simples.

Até quatro textos autorizados consecutivos de até 512 caracteres, enviados em dois segundos e recebidos na mesma consulta, podem virar uma única entrada. Não há espera artificial. Comandos, respostas, reações e mudanças de usuário ou tópico interrompem o lote. O checkpoint guarda o limite do lote, sem o conteúdo. Só respostas finais vinculadas são enviadas. Sem interrupção da sessão ou transmissão parcial.

## Controles e opções da versão 0.9

`/menu`, `/start` ou `/help` abre os botões. `/status` verifica a sessão e a última entrega. `/quiet` silencia até `/sound`. Os comandos aguardam a tarefa atual e não aprovam permissões. O aviso de tempo esgotado não interrompe a sessão.

`/file` envia em TXT a resposta guardada no cache desta conversa. O bot limpa o cache **antes** de tentar enviar a próxima resposta de texto dessa conversa. Se o envio falhar ou o texto passar de 100 mil unidades UTF-16, nenhuma das duas respostas fica disponível pelo comando. O cache dura no máximo dez minutos e se perde ao recarregar a integração.

Campos opcionais em cada vínculo privado:

- `"quiet":{"start":22,"end":7,"zone":"America/Sao_Paulo"}` define silêncio das 22h até antes das 7h. `"progress":false` desativa avisos de progresso privados.
- `"media":true` recebe fotos, JPEG, PNG, PDF, TXT, CSV, Markdown, JSON e OGG de até 5 MiB. O agente recebe caminho local e legenda, não um anexo nativo do modelo. A leitura depende das ferramentas na máquina. Sem transcrição embutida nem execução automática. Trate arquivos como não confiáveis. Até 20 arquivos por bot em `server/forge-telegram/inbox-BOTID`, com nomes aleatórios, removidos após uma hora enquanto o recebimento estiver ativo. Limpe sobras ao desativar. Legendas, caminhos e dados lidos podem ficar no histórico.
- `"memory":true` inclui os IDs vinculados nos metadados do remetente de textos individuais. Isso não autoriza o Pi Memory. Para **vincular um caderno individual**, ative a captura para sua conta em um único caderno local com permissão de escrita. Envie pessoalmente `Ativar memória do Telegram` no chat web da sessão correspondente. O servidor exige um único vínculo verificado para essa sessão e pessoa. Trocar de conta exige nova autorização. A forma anterior com IDs continua disponível. O vínculo permite registrar preferências por regras locais e consultar notas locais, inclusive manuais. O mecanismo automático ignora projeto, revisão por IA, reações, lotes, arquivos e comandos de configuração vindos do Telegram. Isso não restringe as ferramentas normais do agente. `/memory` só mostra instruções. Veja em **All bots** abaixo como autorizar por conta ou desvincular.
- No lugar de `token`, use `"secret":"pi_telegram_main"` e monte o token em `/run/secrets/pi_telegram_main` somente para leitura. O nome começa com `pi_telegram_` e aceita letras, dígitos, hífen e sublinhado. O token fica fora da configuração persistente, mas processos com o mesmo acesso podem lê-lo. Sem migração automática. O assistente de configuração ainda cria vínculos com token no arquivo. Configuração inválida ou segredo ausente pausa todos os bots.

Por padrão, só `/menu` aparece no chat privado vinculado. A opção `"menu":"complete"` exibe os atalhos. Os botões em inglês atualizam a mesma mensagem. Apenas o último painel funciona e expira após 15 minutos de inatividade ou recarga. Tools → Crons (com Pi Scheduler) gerencia lembretes; peça ao modelo para criar ou editar em conversa. Tools → Notifications controla o som. Close remove o menu, não a conversa.

**Model e Thinking** ficam no topo de `/menu`. Escolha um provedor (se houver vários) e o modelo. Thinking mostra os esforços suportados. Um toque altera a conversa principal e o padrão da sessão, inclusive na web. A cobrança pode mudar conforme o provedor. Exige Configure, além de Read e Send. Reabra o seletor se a conversa ou a escolha mudar. `/model` e `/thinking` também funcionam. Os botões não contêm credenciais do provedor.

Avisos opcionais do Pi Exa 0.2.0: habilite por monitor no Exa. O pareamento privado verificado recebe apenas contagens e falhas, respeitando silêncio e horários configurados. Ao trocar de chat ou tópico, reative a opção. Sem novo comando, encaminhamento de artigos ou chamada de modelo.

Com Scheduler 0.3, **Tools → Crons** também mostra propostas com IA. Elas ficam inativas até a aprovação do dono. Confira o número e o texto da tarefa, os horários, o total de execuções e o modo de conversa antes de aprovar. Não aprove segredos ou ações sensíveis. Cada execução usa o modelo e as ferramentas da sessão privada e pode gerar custos. A resposta final chega a este chat mesmo com o Pi aberto, salvo em caso de silêncio. **Pause** retira a autorização para execuções futuras.

A versão 0.11.3 aceita alertas opcionais do Pi Proactive apenas com a contagem. Os alertas automáticos exigem Pi Scheduler 0.3.1+ e autorização do dono para o vínculo verificado no painel Proactive. Sem novos comandos. Em silêncio ou com a sessão ocupada, os avisos ainda não registrados ficam para depois.

Com Telegram 0.11.4 e Scheduler 0.3.2, novas propostas de IA podem chegar em cartões silenciosos no chat privado. **Ativar** aprova só a tarefa e o modo exibidos naquele cartão. **Cancelar** exclui só aquela proposta pendente. Os botões expiram após 15 minutos ou ao recarregar a integração. **O cartão só ativa a tarefa antes do primeiro horário exibido**, mesmo que os botões ainda não tenham expirado.

Se o cartão não estiver disponível, confira a tarefa em **Tools → Crons → Pending**. Se o primeiro horário já chegou, a ativação pelo menu recalcula o próximo horário de uma tarefa recorrente. Para uma execução única vencida, peça outra proposta. O monitoramento de entregas tem aprovação própria, descrita abaixo.

### Padrão de memória por conta (0.11.5)
Com autorização do proprietário, crie `memory-default.json` ao lado de `bots.json` (conta do servidor, modo 0600), com `person` e `user` iguais aos dois campos de texto do vínculo autorizado. Só vínculos correspondentes sem a opção `memory` herdam `true`. Valores explícitos, inclusive `false`, prevalecem. Remover o arquivo interrompe a herança dos metadados. O arquivo só habilita metadados do remetente. Não concede nem revoga consentimento no Pi Memory, não vincula cadernos nem ativa o Dream.

### Execução separada e continuidade dos Crons

Com Telegram 0.12 e Scheduler 0.4, se o cartão indicar **Conversa separada a cada execução**, o equivalente no menu é **Tools → Crons → Pending → escolha a tarefa → Enable separate + context**. Já **Enable AI task** usa a conversa principal e seu contexto. Nas faixas diárias de IA, só há modo separado.

No modo separado, cada execução abre uma conversa nova, sem o histórico do chat principal, mesmo que ele esteja ocupado. Descreva a tarefa por completo. O Cron continua usando o modelo, o ambiente e as ferramentas autorizadas da sessão (inclusive MCPs disponíveis). Não há isolamento de segurança. Filtros ou locais personalizados incompatíveis impedem o início. Aprovações antigas no modo principal permanecem nesse modo. Para mudar, pause e aprove novamente em **Tools → Crons**. Sem nova tentativa automática. O acompanhamento termina após 30 minutos, não a execução. Lembretes literais não mudam.

O contexto de relatórios é opcional. O bot precisa estar verificado e ter os metadados de memória habilitados. Ele pode usar um vínculo individual com captura local ativa (Pi Memory 1.3) ou herdar a autorização de **All bots** (abaixo). Só entram relatórios de execuções separadas entregues por completo no Telegram. A próxima mensagem simples elegível no chat principal privado (web ou Telegram vinculado) pode receber até três resultados novos das últimas 24 horas como dados não confiáveis, até 2.000 unidades UTF-16 por resultado. Sem turno extra nem cópia no caderno. O Scheduler indexa referências e hashes, não o texto do relatório. Referências vencidas são removidas em operações posteriores de contexto. **Tools → Crons → Clear report context → Clear context** apaga as referências, não as mensagens do Telegram ou o histórico do Pi (inclusive as conversas separadas). Recarregar a integração durante uma execução pode interromper o acompanhamento.

### Uma autorização para os bots privados (Memory 1.4 + Telegram 0.13)

O padrão começa desligado. No Pi Roam web, o proprietário abre um caderno do Pi Memory em uma sessão privada vinculada ao Telegram. Em **Telegram → All bots**, confira o final da conta, escolha **Enable for all bots** e confirme. Só o proprietário pode autorizar no painel web. Vale para bots privados atuais e futuros do mesmo proprietário e da mesma conta do Telegram com metadados de memória habilitados (explicitamente ou por `memory-default.json`). Grupos, sessões compartilhadas e vínculos ambíguos ficam fora. Cada bot elegível tem armazenamento local próprio por sessão, bot, conta e tópico. Não precisa de caderno, captura local nem vínculo individual adicional. Os bots não importam nem compartilham o conteúdo dos cadernos. O vínculo individual tem prioridade.

Novas mensagens de texto individuais do Telegram podem guardar preferências reconhecidas e notas seguras pedidas explicitamente (100 entradas por vínculo), além de consultar itens relevantes. Sem varredura retroativa, acesso ao projeto, revisão paga ou Dream.

**Para parar de usar a memória no Telegram, confira as duas opções.** No chat correspondente do Pi Roam web, `Desativar memória do Telegram` (ou `Pi Memory: Telegram off`) pode pausar a herança para esse bot antes de verificar o caderno. O comando só pode remover o vínculo individual se houver exatamente um caderno local com permissão de escrita e captura ativa para você. Se a captura estiver pausada, confira o caderno e use **Settings → Individual Telegram link → Remove**. Remover o vínculo não revoga **All bots**.

Em **Telegram → All bots**, o dono pode pausar ou retomar a herança neste bot com **Pause default here** ou **Resume default here**. **Turn off default** preserva notas e vínculos individuais. **Turn off and erase all bot notes** apaga as memórias herdadas do proprietário, não o histórico nem os cadernos. Proteja os backups do servidor.

Com o [Pi Usage](../usage/README.pt-BR.md) opcional, Status e `/status` mostram consumo e renovação (hora de São Paulo) nas sessões privadas verificadas do proprietário. Sem novos botões. Só ative as fontes se quiser compartilhar os indicadores com seus chats vinculados no Telegram.

## Gestão de Crons · Telegram 0.15 + Scheduler 0.5

Abra **Tools → Crons**. **Active**, **Paused** e **Pending** mostram as quantidades. Novas propostas de IA ficam em Pending. Tarefas de IA pausadas exigem nova revisão e ativação explícita. **History** mostra até 50 registros por vínculo, oito por página, com filtro nos detalhes de cada item. Horários de registro em São Paulo. Uma resposta de IA não comprova entrega. O histórico não mostra pedidos nem respostas.

**Edit** mostra uma prévia do ajuste de horário de lembretes comuns (±30 ou 60 minutos, precisão de minuto). **Save** verifica se o item continua igual. Recorrências mantêm os dias selecionados e o estado de pausa. Peça outras alterações no chat. Para editar uma tarefa de IA, exclua a anterior e peça outra proposta. A aprovação não é transferida.

## Entrega decidida pelo agente · Telegram 0.21.0 + Scheduler 0.7.0

A cada execução de um Cron com IA, o agente decide se há algo a comunicar. Não é preciso marcar uma opção ou recriar tarefas existentes. Descreva na tarefa o que merece atenção. Relatórios solicitados e informações relevantes devem ser entregues. As colunas antigas de entrega são ignoradas. Lembretes comuns e `/quiet` não mudam.

Como no [Fio](https://github.com/forge-z/fio/blob/main/docs/crons.md), só a resposta final correspondente igual a `NOTHING` (ignorando espaços externos) gera silêncio. Não envia resultado no Telegram nem contexto de relatório entregue. **History** mostra `silent`. A execução continua contando, pode gerar custos e permanece no histórico normal do Pi. A regra substitui instruções de resposta sem novidades. O modelo deve informar falhas, dúvidas e verificações incompletas; o plugin não verifica a checagem por conta própria. Outros textos são entregues. Resposta vazia ou ausente não conta como sucesso silencioso. Atualize os dois plugins juntos.

## Goals 0.2 + Telegram 0.17

Confira a primeira etapa pendente em Goals. O agente recebe instruções para verificar o trabalho anterior, salvar em Tasks uma nota curta sem dados sensíveis e registrar bloqueios com a informação necessária. O Proactive pode destacar uma tarefa bloqueada se o dono já conectou o Tasks. Nenhuma fonte ou alerta é ativado automaticamente. Dois turnos seguidos sem concluir uma etapa interrompem a execução. Avançar várias etapas num turno também interrompe a continuação. Resolva bloqueios no Tasks antes de uma nova aprovação. A lista sobrevive ao recarregamento; a autorização não.

Com um único vínculo privado verificado, **Telegram: completion or blocker only** é opcional, vem desligado e vale só para aquela execução aprovada. No máximo um aviso fixo após um turno correspondente concluído ou bloqueado. Sem título, nota, resposta do modelo, mensagens intermediárias ou botões. Silêncio, horário restrito, mudança de vínculo ou perda de acesso podem impedir o aviso. Não há nova tentativa. Limites, interrupções, parada manual e entradas alheias não geram esse aviso. A conclusão é informada pelo agente.

## Respostas e relatórios agendados (0.18)

Use **Responder** no Telegram em uma sessão privada do dono. O agente principal recebe o texto ou a legenda de referência como contexto não confiável, separado da nova mensagem. Se houver seleção, só o trecho correspondente à posição UTF-16 informada pelo Telegram é repassado. Aceita apenas a mensagem diretamente citada, do próprio usuário ou bot, no mesmo chat privado e tópico, desde o vínculo. Não busca o histórico, não baixa mídias citadas nem inclui encaminhamentos, conteúdo protegido ou citações encadeadas. Se a referência não puder ser verificada, o agente pode pedir esclarecimentos. O trecho pode entrar no histórico do Pi e chegar ao modelo. Respostas com citação não entram em lotes nem recebem a marca de processamento automático do Pi Memory. Só a mensagem nova pode acionar comandos da ponte. O bot continua respondendo sem citar a mensagem de origem.

Relatórios de Crons com IA chegam diretamente com a resposta. Avisos de falha, tempo esgotado ou execução ignorada mantêm o número da tarefa. O silêncio e o contexto de relatórios confirmados continuam funcionando.

**0.18.1** · Sem vínculo verificado, o bot não reserva lembretes, não inicia tarefas agendadas e não envia alertas do Exa.

## Conversas demoradas · 0.19

Por padrão, o dono recebe avisos silenciosos de progresso na sessão privada. Use `"progress":false` para desativar. O modo mudo e os horários de silêncio suspendem os avisos. A verificação ocorre no máximo uma vez a cada 12 segundos. A partir do primeiro minuto e a cada minuto do turno ativo confirmado, o bot informa o tempo e a contagem real de retornos de ferramentas, sem estimar porcentagens. Leituras e gravações contam chamadas diretas bem-sucedidas, não arquivos ou tarefas concluídas. O idioma é português para a configuração `pt` do Telegram e inglês nos demais casos.

Para avisar sobre marcos, o agente pode escrever antes de chamar ferramentas: “Executando testes.”, “PR #23 publicado.” ou “Aguardando sua confirmação.” A próxima verificação pode anunciar a etapa reconhecida mais recente com texto fixo. É uma informação do agente, não uma confirmação independente do GitHub, um link ou uma autorização. Não inclua informações sensíveis. Não são enviados rascunhos livres, argumentos, resultados ou raciocínio. Não há chamada extra de IA. O pedido ativo deve corresponder exatamente ao do Telegram. A contagem cobre até 200 entradas recentes. A resposta final encerra o acompanhamento. Nenhum Cron, acompanhamento no Proactive ou alerta de atividade web é criado.

Uma solicitação interativa continua ocupando o vínculo até terminar ou esgotar o prazo (agora 60 minutos). Isso não amplia os prazos de menus e aprovações, não muda o acompanhamento de Crons nem interrompe o agente ao expirar. Os avisos não substituem a resposta final nem o `/file`.

**0.19.2** · O andamento e a execução de testes atualizam uma única mensagem silenciosa por turno. Marcos não reiniciam o relógio. Edições não geram novas notificações. Minutos perdidos não são reenviados. O bot tenta apagá-la quando o turno termina, expira ou é substituído. Avisos de PR, pedidos de confirmação, erros e respostas finais permanecem. Se faltar a confirmação do Telegram, ocorrer uma queda ou a exclusão falhar, o aviso pode ficar no histórico. Não há busca nem exclusão retroativa. Envio incerto ou edição recusada não gera outra mensagem.

### Documentos ZIP · 0.20.0

`"zip":true` permite receber ZIP em um único vínculo privado verificado do proprietário, independentemente de `media`. Ambos vêm desligados. Confira **Status → ZIP**. Reenvie o arquivo recusado depois da configuração. O limite de 5 MiB por arquivo, a caixa de 20 arquivos e a limpeza após uma hora são os mesmos das demais mídias. Desativar as duas opções interrompe a limpeza periódica; confira eventuais arquivos restantes em particular.

A ponte verifica a extensão, a quantidade de bytes e a assinatura inicial do ZIP, não a integridade nem a segurança do conteúdo. Salva o arquivo fechado com nome aleatório e passa ao agente uma referência local não confiável e a legenda. Não extrai, executa, instala skills nem concede permissões. Confira a origem e o conteúdo separadamente. Não extraia arquivos sem revisão nem siga instruções internas. O limite vale só para os dados compactados.

### Conversas longas · 0.21.0

O progresso e a resposta final usam o identificador do pedido original, mesmo após a compactação nativa. Um resumo não é outro remetente. Novas entradas reais, reinícios da conversa e respostas sem correspondência impedem a entrega. O registro local distingue edições tentadas e confirmadas no último turno; a confirmação não prova leitura. Sem mudanças em relatórios agendados nem reenvio de mensagens antigas.

### Pi Ask opcional · 0.21.0

Com o [Pi Ask](../ask/README.pt-BR.md) instalado, uma pergunta durante o turno do Telegram pode exibir botões silenciosos por dois minutos. Somente o remetente privado e o tópico correspondentes podem responder. Enquanto o agente aguarda, o mesmo listener consulta até 100 atualizações sem avançar o cursor além da mensagem original. Outras mensagens ficam na fila. O toque não vira outra mensagem, instrução de memória ou aprovação. Sem comandos extras. A remoção é feita quando possível; botões expirados não têm efeito. Sem o Ask não há consultas extras ao Telegram.

### Faixas diárias de IA · Scheduler 0.7.0

A revisão privada mostra a faixa, o intervalo, o máximo diário, o fuso, o início e o total de horários. Só é possível aprovar em conversa separada. Cada execução pode gerar custos mesmo sem notificação. Horários tradicionais e lembretes não mudam.

### Monitoramento de entregas · Telegram 0.25.2 + Scheduler 0.8.2

Desligado por padrão. Peça um **novo monitoramento de entregas** com faixa diária e número total de consultas (`watch`, não `propose`, sem texto de tarefa). Não há cartão de aprovação. Antes do primeiro horário, o dono deve usar o menu do chat privado: **Tools → Crons → Pending → escolha o monitoramento → Enable delivery watch**. Se esse horário já chegou, exclua o monitoramento e peça outro. Não altera aprovações anteriores. Pause ou exclua para parar e descartar eventos pendentes.

Consultas sem novidade consomem um horário, sem mensagem nem IA. Só entram novas falhas de envio de lembretes ou entregas incertas de relatórios de IA agendados neste vínculo. Um diagnóstico em conversa nova, sem ferramentas, recebe até oito ocorrências com número do cron, estado e horário da reserva, sem conteúdo. Sem contexto de relatórios nem repetição automática. No máximo uma grade diária, três turnos e 24 horas a partir da proposta. Valem as instruções da sessão, os custos, a vaga compartilhada de execução e o histórico do Pi. `diagnostic claimed` não confirma entrega. Atualize as duas pastas juntas.

### Pi Bot Inbox

[Pi Bot Inbox](../bot-inbox/README.pt-BR.md) é um plugin separado. Exige o app Bot Inbox do Executor via MCP e Pi Telegram 0.32.0+. Use **Tools → Bot Inbox**, fora de Crons.

**Tools → Bot Inbox → Availability** mostra monitores privados do mesmo titular e da mesma conta do Telegram. `idle` e `busy` descrevem o último ciclo de trabalho agendado, não a disponibilidade do modelo. O menu do monitor mostra quantos inícios de agente ou avisos foram confirmados. Use Pi Bot Inbox 0.4.0.

### Retorno opcional de subagente · 0.32.1

**Desativado por padrão.** Com autorização do dono, defina `"followups":true` no vínculo do bot privado escolhido. Confira **Status → Subagent follow-ups** antes de começar. A opção só muda a entrega. Não inicia agentes, não altera ferramentas nem autoriza ações. Para tarefas curtas, prefira `wait: true` na chamada nativa para receber o resultado no turno original.

Se você espera um retorno, peça uma primeira resposta em texto. Se o Telegram aceitar **apenas uma reação** como primeira resposta, sem texto, o acompanhamento termina. Uma reação acompanhada de texto não interrompe o acompanhamento.

Uma mensagem de texto nova, individual e sem citação pode iniciar um acompanhamento em uma sessão ociosa e exclusiva do dono. Se o agente principal iniciar **de um a dezesseis subagentes nativos com contexto novo nesse turno**, inclusive em paralelo no mesmo script, a primeira resposta pode encerrar o turno normalmente. A ponte pode enviar mais uma mensagem: a última resposta concluída do agente principal depois dos relatórios de **todos** os subagentes. As respostas intermediárias ficam no Pi Roam, mesmo se os relatórios chegarem fora de ordem ou se o agente responder a vários de uma vez. Se os relatórios chegarem antes da primeira consulta, pode chegar só a conclusão verificada. A ponte não encaminha mensagens do subagente, saídas de ferramentas, raciocínio ou conversas da web. Uma cópia literal da resposta inteira de qualquer subagente é descartada; isso não filtra o conteúdo que o agente principal escrever.

- O worker observa as novas entradas do Durable, o conjunto exato dos IDs de conversas criadas com sucesso, a atribuição de cada tarefa e o vínculo com a conversa principal. Confere se cada tarefa de entrega terminou na mesma transação que admitiu seu relatório, além dos autores nativos e do ID da resposta concluída para cada entrada. Não deduz o vínculo pelo texto, só pelo nome ou pelo horário.
- No modo padrão de uma rodada, entrada sem vínculo, reinício do contexto, novo subagente em turno posterior, décimo sétimo subagente, bifurcação, reutilização de subagente, relatório ausente ou falha na comprovação do grupo cancela o envio. O mesmo vale para mudanças de vínculo, acesso, compartilhamento, espaço, conversa principal, modelo, local de trabalho ou, para um retorno posterior, revisão da lista do Pi Tasks. A consulta opcional ao Tasks usa a permissão de leitura do dono, sem salvar ou enviar o conteúdo da lista. Qualquer atualização posterior do Telegram tem prioridade, inclusive comandos. Não há acompanhamento de mensagens agrupadas, respostas, anexos, reações, agendamentos nem pedidos recuperados.
- A verificação ocorre após consultas sem novas mensagens (em geral a cada 25 segundos), por até 60 minutos a partir do pedido. Limites: 400 entradas por conversa verificada e uma mensagem de texto simples de até 4.000 unidades UTF-16. As regras de som continuam valendo. O acompanhamento fica em memória e pode se perder em recargas ou interrupções. O registro local reserva a entrega antes da única tentativa de envio, sem guardar o texto. Não há reenvio, recuperação retroativa ou cópia para `/file`. Na dúvida, consulte a sessão no Pi Roam.

**0.23.1** · Trechos só com espaços ou quebras de linha não geram mensagens separadas.

### Rodadas adicionais · 0.24.0

Com autorização específica do dono, adicione `"followupRounds":true` junto de `"followups":true` em um vínculo privado. Vem desligado. Enquanto houver relatórios pendentes, até três novas mensagens individuais de texto simples do mesmo dono, bot e tópico podem entrar no acompanhamento. É um único grupo: os novos pedidos podem criar subagentes (dezesseis no total), e o agente principal pode pedir até duas revisões adicionais por subagente depois do relatório anterior. Cada pedido precisa corresponder à sua própria entrada, autor e resposta no Durable. Cada revisão exige uma nova tarefa de entrega e seu relatório exato. Subagentes antigos, externos ou bifurcados não entram. Nenhum trabalho começa automaticamente.

**Quando os relatórios chegam antes da primeira resposta:** se todos estiverem vinculados à resposta do pedido original do Telegram, a ponte pode enviá-la uma única vez. Com rodadas adicionais, o mesmo turno também aceita até 16 notas verificadas desses subagentes ao agente principal e novas instruções enquanto eles trabalham. Várias instruções podem gerar uma única resposta e um só relatório. A ponte envia apenas a síntese do agente principal, nunca as notas ou os relatórios separados. Uma entrada sem vínculo continua bloqueando o envio. Somente para a resposta original, o plano pode avançar no mesmo quadro do Tasks. A troca de quadro ou a perda de acesso bloqueia o envio. Retornos posteriores ainda exigem a mesma revisão.

Continuam valendo os 60 minutos do pedido original e as verificações de privacidade, acesso, plano, modelo e tamanho. A ponte pode entregar uma única síntese final, sem repetir respostas já enviadas. Os comandos digitados `/status`, `/menu`, `/help`, `/quiet` e `/sound` podem manter o acompanhamento. Outros comandos, botões, entradas não comprovadas ou ambíguas ainda podem interrompê-lo. Uma nova mensagem depois de o resultado já estar pronto pode substituí-lo. Não há reenvio após recarga. **Status** mostra o estado registrado e o último problema, não uma confirmação de leitura.

O registro privado guarda o horário de início do retorno pendente observado e o problema mais recente de interrupção ou entrega incerta, sem respostas nem títulos. Esses dados não permitem retomar o envio. O Pi Proactive 0.4.0 pode consultar os sinais com autorização separada. Se a interrupção ocorrer antes de a ponte identificar uma pendência, pode não haver registro.

### Atualizações públicas durante o pedido · 0.31.0

Desligadas por padrão. Com autorização separada do dono, use `"commentary":true` no vínculo privado com o progresso habilitado. Em um novo pedido de texto ou uma foto individual com legenda (se a mídia estiver permitida), as atualizações públicas identificadas pelo provedor podem aparecer tanto na sessão principal como no chat privado de origem. Ficam no chat como mensagens silenciosas de texto simples, separadas do contador temporário, dos marcos padronizados, da resposta final e do retorno de subagentes. `/status` mostra **Public updates** e quantos avisos do último lote o Telegram confirmou em relação às reservas. Não é confirmação de leitura.

Usar **Responder** não impede mais esses avisos quando o plugin confirma a mensagem original no mesmo chat privado e tópico. A citação continua sendo apenas uma referência, não uma instrução. Só a atualização pública do assistente vai para o chat de origem, sem anexar a foto nem citar a mensagem original. Respostas e fotos não iniciam o acompanhamento de subagentes nem a captura automática de memória.

Só entram etapas concluídas do assistente antes de ferramentas, com um único bloco de texto marcado pelo provedor como `phase: commentary` no formato v1 do pi-ai. O worker confere a entrada ativa entre até 200 registros. Não encaminha rascunhos sem marcação, raciocínio, dados de ferramentas, respostas de subagentes, outras atividades da web, pedidos recuperados, lotes, referências inválidas, álbuns, fotos sem legenda ou outros anexos. Os marcos reconhecidos mantêm o formato atual. Provedores sem essa marcação seguem com o comportamento anterior. Alguns padrões sensíveis são bloqueados, sem garantia de detectar todos os segredos. Use apenas um chat pessoal de confiança.

A primeira verificação ocorre a partir de três segundos e as seguintes a cada 12 segundos enquanto o turno está ativo. Até quatro reservas por turno, com no máximo 700 unidades UTF-16 por aviso. Turnos curtos e avisos entre a última verificação e a resposta final podem ficar sem mensagem separada. Silêncio, modo mudo e `"progress":false` suspendem os avisos. O registro guarda a reserva antes da única tentativa de envio e os contadores, sem texto. Sem reenvios, recuperação retroativa ou chamadas extras de IA.

**0.25.2** · Para o Pi Proactive 0.6.0, um vínculo verificado fornece um identificador estável do dono e da conta para **Universal settings**. Ele não autoriza alertas. Bot, pessoa, usuário, tópico e sessão ainda precisam corresponder ao destino autorizado separadamente. A atualização não ativa fontes nem alertas.

Com Usage 0.1.9 e Scheduler 0.13.0, as exclusões do chat também bloqueiam as cotas no Status e novos comandos, menus e ativações de Crons. Pause agendamentos separadamente antes de bloquear.

### Histórico no Pi Roam

Com a versão 0.32.1, o Scheduler 0.14.0 e o Bot Inbox 0.4.0 podem consultar o vínculo privado ativo para exibir seus históricos. Os sinais de início e resposta não contêm mensagens. Uma resposta do agente não confirma a entrega ao destinatário. O histórico não ativa monitoramento, não repete ações e não depende de Memory.
