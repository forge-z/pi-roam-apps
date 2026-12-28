# Pi Scheduler

Lembretes locais persistentes para Pi Telegram 0.29.0 no Pi Roam 1.12.0, Linux e Node 26.15. A entrega de lembretes não usa IA nem exige outro token. Instale as duas pastas separadamente.

Na conversa do Telegram ou na sessão vinculada, peça “Me lembre de fazer uma pausa em 15 minutos” ou “Toda segunda às 9h, me lembre de revisar o plano”. O modelo usa `forge__scheduler__tools__reminders` para criar, consultar, editar, pausar, retomar e excluir lembretes de texto. Agentes com essa ferramenta na sessão vinculada podem gerenciar os lembretes desse chat. Use apenas sessões de confiança. Em `/menu` → Tools → Crons, consulte detalhes, pause, retome, confirme a exclusão ou veja History. Comandos antigos de `/agenda` continuam disponíveis.

Aceita intervalo relativo, data local, horário diário, dias úteis (segunda a sexta) e um dia da semana. Fuso padrão America/Sao_Paulo. Em mudanças de horário, recorrências avançam nos horários inexistentes e disparam uma vez nos repetidos; datas únicas ambíguas são recusadas. Até 16 itens por vínculo. Apenas recorrentes podem ser pausados.

O Telegram consulta a agenda a cada cinco segundos pelo canal interno forge.scheduler.telegram.v1, com vínculo verificado e acesso à sessão. Pausar um vínculo no Telegram impede novas reservas de entrega para aquele bot após a releitura, sem cancelar autorizações. Isso é diferente de desativar uma ferramenta do agente. Ao retornar, disparos atrasados do mesmo lembrete são agrupados em um só. A reserva antes do envio evita repetição, mas falhas não têm reenvio automático e cancelar não recolhe um envio iniciado. `/quiet` silencia. `server/forge-scheduler/agenda.sqlite` guarda em texto claro os lembretes, a última resposta de comando e 50 estados de entrega por vínculo. Proteja backups. Desvincular não apaga os dados. Gerencie a agenda no Telegram, não nas configurações da web.

## Ferramentas do agente · 0.12.0

Mantenha o padrão em **Global → Settings → Agent tools → Scheduler**. Para excluir um chat ou projeto, abra **Settings → Agent tools → Scheduler** nesse local e escolha **Disable here** na opção herdada. Para voltar a usar, acesse **Settings → Disabled here → Scheduler → Enable** no mesmo local. A partir do próximo pedido, `reminders` sai ou volta naquele chat ou nos chats atuais e futuros que herdam do projeto. Outros projetos e configurações locais mais próximas não mudam.

Isso não interrompe chamadas em andamento, não muda permissões, não desconecta o Telegram nem altera agendamentos. Com Telegram 0.26.1, a exclusão também bloqueia novos comandos, menus e ativações de Crons. As entregas e os trabalhos já autorizados podem continuar. Se necessário, pause os agendamentos antes. As ferramentas de configuração podem aparecer; mudanças exigem Admin. Para pausar toda a integração de um bot, veja [Pi Telegram](../telegram/README.pt-BR.md). Na volta, lembretes atrasados podem chegar, tarefas de IA podem rodar e horários perdidos podem expirar.

Para ajustar opções individuais, escolha **⋯ → Override here** na linha de **Scheduler**. A cópia começa com as opções herdadas. A partir do próximo pedido, vale o conjunto mais próximo, sem sincronizar mudanças posteriores do nível acima. Exclua só a cópia local para voltar a herdar.

**Manage reminders and propose AI tasks or delivery watches** (`reminders`) controla os lembretes e as propostas do agente. Não vincula um chat, não autoriza tarefas nem interrompe agendamentos existentes. Para pausá-los ou excluí-los, use **Tools → Crons** no Telegram.

**Agents pick their own tools** controla as ferramentas de configuração separadamente. O agente precisa de Admin para alterar as opções.

## Tarefas com IA (0.3)

Exemplo: “Toda segunda às 9h, resuma as notícias públicas sobre tecnologia, quatro vezes.” A mesma ferramenta usa **propose** com `text`, `when` e `runs` (1–30 nos horários tradicionais, padrão 1). Só o dono pode ativar a proposta. Confira antes o texto completo, o horário, a quantidade e o modo de conversa. Clientes antigos não ativam tarefas. O limite de 16 itens inclui propostas e lembretes.

Nos dois modos, cada execução pode gerar custos e enviar a resposta final ao Telegram mesmo com o Pi aberto. Use uma sessão confiável com permissões mínimas. Não há isolamento adicional nem teto financeiro. Não inclua segredos nem agende ações sensíveis. Os textos ficam na agenda local e, após a execução, na sessão. Desligar a ferramenta de gerenciamento não cancela autorizações existentes.

O modo principal aguarda a sessão ficar livre. Trocar a conversa principal pausa a tarefa. Nos agendamentos comuns, ocorrências acumuladas são agrupadas. Com mais de uma hora de atraso, a ocorrência é descontada do limite sem execução. Não há nova tentativa automática. A reserva é registrada antes do disparo e pode ficar sem resultado após interrupção. Com Pi Telegram 0.11.2, após 30 minutos termina o acompanhamento da resposta, não o trabalho do agente. Pausar ou excluir não interrompe uma execução já reservada. Para isso, use Stop no Pi.

Desde a versão 0.3.1, um relógio local emite um sinal sem dados a cada cinco minutos enquanto o plugin está ativo. O Dream opcional usa esse sinal sem bot, modelo ou execução do agente.

No cartão que chega sem som no Telegram privado (Telegram 0.11.4 + Scheduler 0.3.2), **✅ Ativar** aprova o modo exibido. **❌ Cancelar** exclui só aquela proposta pendente. Os botões duram até 15 minutos e expiram ao recarregar a integração. Ative **antes do horário de início indicado**, mesmo que ainda não tenham passado 15 minutos. Se esse horário já chegou e a tarefa é recorrente, aprove pelo menu para começar no próximo horário. Para uma execução única vencida ou qualquer alteração, exclua a proposta e peça outra.

### Execução separada e continuidade dos Crons

Se o cartão indica “Conversa separada a cada execução” (Telegram 0.12 + Scheduler 0.4), o caminho equivalente no Telegram é `/menu` → **Tools → Crons → Pending → selecionar tarefa → Enable separate + context**. Cada execução abre uma conversa nova no Pi, mesmo com o chat principal ocupado. Usa o modelo, o ambiente e as ferramentas autorizadas da sessão (inclusive MCPs disponíveis), mas não recebe o histórico do chat. Descreva a tarefa por completo. Filtros ou locais personalizados incompatíveis impedem o início. Nas faixas diárias, só há modo separado.

Já **Enable AI task** executa a tarefa na conversa principal aprovada da sessão privada do dono, com o modelo, as ferramentas e o contexto atuais. O mesmo vale para aprovações antigas. **Pause** retira a autorização. Para retomar ou mudar de modo, revise e aprove de novo em **Tools → Crons → Paused**. Lembretes literais não mudam. Recarregar a integração durante uma execução pode interromper o acompanhamento.

Para consultar relatórios com o Pi Memory, use um bot privado verificado com metadados de memória habilitados. `memory-default.json` só habilita os metadados, não dá consentimento. Se o dono já autorizou **Telegram → All bots** em um caderno (Memory 1.4 + Telegram 0.13), cada bot elegível da mesma conta pode usar seu próprio armazenamento, sem precisar de outro caderno ou vínculo individual. O vínculo individual com um caderno (Memory 1.3) tem prioridade. Para criá-lo, ative a captura local e envie pessoalmente `Ativar memória do Telegram` no chat privado do Pi Roam na web.

Só entram relatórios de execuções separadas entregues por completo no Telegram. A próxima mensagem simples elegível no chat principal privado (web ou Telegram vinculado) pode receber até três resultados novos das últimas 24 horas como dados não confiáveis, até 2.000 unidades UTF-16 por resultado. Sem turno extra nem cópia no caderno. O Scheduler indexa referências e hashes, não o texto do relatório. As operações de contexto seguintes removem referências vencidas. **Tools → Crons → Clear report context → Clear context** apaga as referências, não as mensagens do Telegram ou o histórico do Pi (inclusive as conversas separadas).

No chat do Pi Roam na web, `Desativar memória do Telegram` pode pausar a herança da conta para esse bot antes de verificar o caderno. Para remover o vínculo por comando, é preciso haver um único caderno local gravável com captura ativa para você. Se a captura estiver pausada, confira o vínculo no caderno e use **Settings → Individual Telegram link → Remove**. Remover o vínculo não revoga **All bots**. Confira esse padrão à parte.

## Gestão de Crons · Telegram 0.15 + Scheduler 0.5

Abra **Tools → Crons**. **Active**, **Paused** e **Pending** mostram as quantidades. Novas propostas de IA ficam em Pending. Tarefas de IA pausadas exigem nova revisão e ativação explícita. **History** mostra até 50 registros por vínculo, oito por página, com filtro nos detalhes de cada item. Horários de registro em São Paulo. Uma resposta de IA não comprova entrega. O histórico não mostra pedidos nem respostas.

**Edit** mostra uma prévia do ajuste de horário de lembretes comuns (±30 ou 60 minutos, precisão de minuto). **Save** verifica se o item continua igual. Recorrências mantêm os dias selecionados e o estado de pausa. Peça outras alterações no chat. Para editar uma tarefa de IA, exclua a anterior e peça outra proposta. A aprovação não é transferida.

## Entrega decidida pelo agente · Telegram 0.21.0 + Scheduler 0.7.0

A cada execução de um Cron com IA, o agente decide se há algo a comunicar. Não é preciso marcar uma opção ou recriar tarefas existentes. Descreva na tarefa o que merece atenção. Relatórios solicitados e informações relevantes devem ser entregues. As colunas antigas de entrega são ignoradas. Lembretes comuns e `/quiet` não mudam.

Como no [Fio](https://github.com/forge-z/fio/blob/main/docs/crons.md), só a resposta final correspondente igual a `NOTHING` (ignorando espaços externos) gera silêncio. Não envia resultado no Telegram nem contexto de relatório entregue. **History** mostra `silent`. A execução continua contando, pode gerar custos e permanece no histórico normal do Pi. A regra substitui instruções de resposta sem novidades. O modelo deve informar falhas, dúvidas e verificações incompletas; o plugin não verifica a checagem por conta própria. Outros textos são entregues. Resposta vazia ou ausente não conta como sucesso silencioso. Atualize os dois plugins juntos.

**0.7.0** · Escolha a primeira ocorrência em até 365 dias. Os detalhes mostram o texto completo uma vez. As prévias usam até 90 pontos de código Unicode. Durante os 30 minutos de acompanhamento, uma das 50 vagas do histórico protege a reserva de IA pendente mais recente.

## Faixas diárias de IA · 0.7.0

Uma proposta ocupa uma vaga. Exemplo: `when: "daily 07:00-22:00/30m"`, `runs: 31`, `zone: "America/Sao_Paulo"`. Inclui as duas pontas. Começando às 7h são 31 horários no dia. Se a aprovação ocorrer no meio do dia, começa no próximo horário e o saldo continua no dia seguinte. Intervalos de 30, 60 ou 120 minutos com as pontas alinhadas no mesmo dia. Na mudança do relógio, pula horários inexistentes e usa apenas a primeira ocorrência dos repetidos.

`runs` indica o **total**, não a quantidade diária. Máximo: 30 vezes os horários de um dia completo, limitado a 930. Sem renovação automática. Cada horário pode iniciar uma conversa separada e gerar custos, inclusive quando não houver mensagem. Exige Pi Telegram 0.21.0 ou superior e aprovação do dono no modo separado. Uma escolha de esclarecimento não autoriza a tarefa. Os horários tradicionais mantêm o limite de 30 execuções. Lembretes literais não aceitam faixas.

Só o minuto agendado permite iniciar a tarefa. Horários perdidos descontam do saldo sem reexecução. Uma consulta atrasada agrupa as perdas em um registro; somente um horário atual pode iniciar. Pausar revoga a autorização. Uma nova aprovação usa o saldo a partir do próximo horário futuro. Exclua tarefas em faixa antes de voltar a uma versão antiga, que não entende o formato.

## Monitoramento de entregas · Scheduler 0.8.2 + Telegram 0.23.1

**Desligado por padrão.** Para acompanhar entregas agendadas deste vínculo sem pagar por IA a cada consulta, peça um **novo monitoramento de entregas**. Exemplo: “Verifique falhas de entrega dos agendamentos a cada 30 minutos das 07:00 às 22:00, horário de São Paulo, 31 consultas no total.” A ferramenta de lembretes usa `action: "watch"`, `when: "daily 07:00-22:00/30m"`, `zone: "America/Sao_Paulo"`, `runs: 31`. Não aceita `text`, condições arbitrárias ou acesso externo. As faixas normais de `propose` continuam chamando a IA em cada horário elegível. Nada converte, cancela ou aprova agendamentos anteriores.

No Telegram privado do proprietário, abra **Tools → Crons → Pending → escolha o monitoramento**. Confira fonte, condição, fuso, início, número de consultas, limite de IA e validade. Toque em **Enable delivery watch** antes do primeiro horário. Só esse botão de uso único autoriza. Agentes, mensagens e botões do Pi Ask não autorizam. O menu expira em 15 minutos. Um monitoramento por vínculo, mesmo pendente ou pausado. Pausar ou excluir revoga a autorização e limpa os eventos pendentes. Aprovar novamente antes do próximo horário mantém saldo e prazo originais. Se o horário passar antes da aprovação, exclua e peça outra proposta.

- O SQLite registra apenas novos envios de lembretes com estado `failed` ou relatórios de IA agendados que passam de `answered` para `delivery uncertain` no mesmo vínculo. Não entram reservas anteriores à aprovação, outros monitoramentos, respostas ausentes, silêncio, horários pulados ou histórico anterior. Problema de envio não comprova falta de recebimento nem falha da tarefa.
- **Sem evento novo, não há chamada ao modelo nem mensagem.** Cada consulta consome um horário. Com evento, um turno em conversa nova, sem ferramentas, agrupa até oito ocorrências pendentes mais recentes por número do cron, estado e horário da reserva. Sem texto da tarefa, resultados ou contexto de relatórios. A resposta vai para este chat. Valem instruções da sessão, custo e histórico normal do Pi. O limite de turnos não é um teto financeiro.
- No máximo uma grade diária de consultas (até 48), três diagnósticos e 24 horas a partir da proposta. Vale o primeiro limite atingido. Tarefas de IA já vencidas têm prioridade. Atrasos consomem horários sem repetição. Eventos pendentes podem entrar na próxima consulta válida. O diagnóstico ocupa a vaga de execução e pode atrasar outras tarefas.
- Horário, eventos consumidos, saldo e histórico são gravados juntos **antes** do despacho. Uma interrupção pode deixar `diagnostic claimed` com resultado desconhecido. Sem nova tentativa ou devolução. Revogar não cancela uma reserva já feita. Mantenha o relógio correto e não restaure autorizações ou cursores antigos de cópias de segurança. Remova os monitoramentos antes de voltar de versão.

## Bot Inbox · Scheduler 0.12.0 + Telegram 0.29.0

**Watch & reply** monitora e responde com um toque se o login atual do Executor já permite `<bot>.reply`. Caso contrário, **Enable + agent** só resume. Monitores antigos de resumo continuam sem responder até você escolher **Enable replies**. **Summaries only** desliga as respostas sem reiniciar o monitor nem cancelar trabalho iniciado. O agente é instruído a responder uma vez por recado direto ainda sem resposta, na conversa original. Não deve responder a réplicas, avisos gerais, canais ou decisões pendentes. São instruções ao modelo, não um isolamento técnico.


**Desligado por padrão.** A integração do Telegram já consulta o Scheduler localmente a cada cinco segundos, em média. Dentro da faixa aprovada, o Scheduler reserva uma consulta por minuto do relógio e acessa o Executor por HTTPS de saída. Não é preciso abrir uma porta pública, criar um webhook, instalar outro serviço nem chamar um modelo para consultar a caixa. Sem novidade, não há mensagem nem chamada de IA. O monitor é independente de `watch`, das faixas de IA e do exemplo local `botInbox`. Instalar, iniciar ou parar o monitor não converte nem pausa nenhum Cron.

### Antes de aprovar

**Já entrou no Executor?** No chat privado verificado do Telegram, abra `/menu` → **Tools → Crons → Bot Inbox**. Só o dono pode aprovar. Ao mostrar os dados da conexão do chat, o Pi pode se reconectar para listar as ferramentas, sem chamar nenhuma. O Pi não concede novos acessos.

- **Login atual:** o chat vinculado no Pi precisa de exatamente um servidor MCP local chamado `Executor` (sem distinguir maiúsculas de minúsculas), com alias em branco ou `executor`. Só o dono e o agente desta sessão (**Use**) têm acesso. Pode haver outros apps. O que conta é a lista de ferramentas, não o nome do modo no Executor. O `bot_inbox` precisa oferecer `demo.changes` e `demo.thread` mesmo para avisos. Também aceita `demo.list`, `demo.post` e `demo.reply`, sem outras operações ou bots. Troque `demo` pelo prefixo do seu bot.
- **Login exclusivo:** um único servidor local `inbox_` tem prioridade. Se falhar, o Pi não tenta outra conexão. A revisão inicial é local. Para isolar a leitura, use uma [conexão restrita do Executor](https://executor.sh/docs/mcp/scoped-connections) apenas com Bot Inbox → **Specific tools** → `demo.changes` no modo **per-app**. Confira o escopo no Executor. Use `inbox_demo` como nome e alias, mantenha o acesso **só para o dono** (agentes: **None**) e faça o login OAuth pessoalmente.

Nos dois casos, use **MCP server → Web address** com login ativo no chat vinculado, sem herança nem configuração por arquivo: `https://mcp.executor.sh/mcp?connection=<id>` com sufixo opcional `&tool_mode=per-app`. O ID tem de 16 a 64 caracteres (letras ASCII, dígitos, `_` ou `-`) e começa por letra ou dígito.

Após a aprovação, o monitor chama apenas `bot_inbox` → `<bot>.changes`. Com o login atual, **o código limita a leitura, não a credencial**: ela pode permitir gravações e acesso a outros apps. A aprovação nunca passa para outra conexão. O Pi não distingue uma troca de login no mesmo endereço. Pare o monitor antes de mudar conta, conexão, app, vínculo ou permissões.

### Controles do dono e limites

Confira a conexão, a caixa, o vínculo, o primeiro horário, os limites e a validade. Os botões valem uma única vez, por até 15 minutos e só antes da primeira consulta. Nem o agente, nem uma mensagem, nem o Pi Ask podem aprovar. Escolha:

- **Alerts only** — um aviso fixo por lote com novidade, sem IA.
- **Watch & reply** / **Enable + agent** — uma conversa nova por lote com novidade para resumir os itens selecionados em português no próprio chat. O agente usa o acesso a `<bot>.thread` já autorizado na sessão, nunca o login exclusivo. A instrução manda tratar mensagens como dados não confiáveis e proíbe executar ordens dos recados. **Não é um ambiente isolado de ferramentas**: valem modelo, instruções, workspace, ferramentas e acessos MCP da sessão. Cada início pode gerar várias chamadas pagas, custos de ferramentas e histórico no Pi. O resultado não entra no contexto de relatórios de Crons.
- **Stop inbox watch** — encerra as consultas e invalida entregas pendentes. Não cancela um trabalho que já começou. Para revogar também a conexão, use o Executor. Pare antes de excluir qualquer um dos plugins ou voltar de versão. Se a integração ficar indisponível ou o plugin for bloqueado, as consultas podem ficar suspensas. Perda de acesso privado ou mudança de identidade detectada pode encerrar o monitor. Restaurar o acesso não equivale a uma nova aprovação.

Na aprovação, uma leitura da posição atual ignora o histórico. A cada 60 segundos, **das 07h às 22h, inclusive, em America/Sao_Paulo** (até 901 consultas por dia), o monitor busca em ordem até 16 IDs novos de recados e respostas recebidos. Inclui recados gerais e respostas em conversas antigas, mas não o que o próprio bot escreveu. O que chega à noite espera até a abertura. Vale o limite que chegar primeiro: 30 dias desde a revisão ou **930 lotes com novidade no total**, sem renovação. Não há reposição de minutos perdidos nem garantia de pontualidade. Outros Crons têm prioridade. Enquanto uma tarefa agendada roda, um novo resumo aguarda uma consulta livre. Depois de iniciado, o resumo ocupa a mesma vaga e pode atrasar outras tarefas. O acompanhamento termina em 30 minutos, não necessariamente a execução.

`{}` → `{source, head}`; `{source, after}` → `{source, head, after, ids}`. Uma operação fixa por consulta, com limite de cinco segundos para a leitura. A geração da caixa precisa ser estável, a posição máxima não pode recuar e a resposta deve confirmar o cursor e trazer os próximos IDs sem lacunas. Erros, IDs inválidos, repetições ou lacunas podem interromper o monitor, com aviso genérico se ainda autorizado. Confira os itens pendentes manualmente **antes** de reativar: a nova leitura inicial vai ignorá-los. Não há nova tentativa automática de um aviso já reservado, de um início não confirmado ou de uma entrega incerta.

`server/forge-scheduler/inbox.sqlite` é separado da agenda. Guarda o estado da aprovação e dos horários, identificadores resumidos, geração, posições e hashes dos eventos, sem credenciais nem textos. O horário é reservado antes da leitura; cursor, hashes e saldo de lotes são gravados antes do envio. Uma interrupção pode causar a perda do aviso. Registros vencidos ficam inativos e são limpos na inicialização ou na revisão. Proteja esse arquivo e não restaure aprovações ou cursores antigos em serviço.

**0.8.2** · Retomar um lembrete recorrente já ativo não altera a próxima entrega.
