# Pi Scheduler

Lembretes locais persistentes para Pi Telegram 0.21.0 no Pi Roam 1.12.0, Linux e Node 26.15. A entrega de lembretes não usa IA nem exige outro token. Instale as duas pastas separadamente.

Na conversa do Telegram ou na sessão vinculada, peça “Me lembre de fazer uma pausa em 15 minutos” ou “Toda segunda às 9h, me lembre de revisar o plano”. O modelo usa `forge__scheduler__tools__reminders` para criar, consultar, editar, pausar, retomar e excluir lembretes de texto. Agentes com essa ferramenta na sessão vinculada podem gerenciar os lembretes desse chat. Use apenas sessões de confiança. Em `/menu` → Tools → Crons, consulte detalhes, pause, retome, confirme a exclusão ou veja History. Comandos antigos de `/agenda` continuam disponíveis.

Aceita intervalo relativo, data local, horário diário, dias úteis (segunda a sexta) e um dia da semana. Fuso padrão America/Sao_Paulo. Em mudanças de horário, recorrências avançam nos horários inexistentes e disparam uma vez nos repetidos; datas únicas ambíguas são recusadas. Até 16 itens por vínculo. Apenas recorrentes podem ser pausados.

O Telegram consulta a agenda a cada cinco segundos pelo canal interno forge.scheduler.telegram.v1, com vínculo verificado e acesso à sessão. Desativar qualquer plugin suspende entregas. Ao retornar, disparos atrasados do mesmo lembrete são agrupados em um só. A reserva antes do envio evita repetição, mas falhas não têm reenvio automático e cancelar não recolhe um envio iniciado. `/quiet` silencia. `server/forge-scheduler/agenda.sqlite` guarda em texto claro os lembretes, a última resposta de comando e 50 estados de entrega por vínculo. Proteja backups. Desvincular não apaga os dados. Sem interface web nesta versão.

## Tarefas com IA (0.3)

Exemplo: “Toda segunda às 9h, resuma as notícias públicas sobre tecnologia, quatro vezes.” A mesma ferramenta usa **propose** com `text`, `when` e `runs` (1–30 nos horários tradicionais, padrão 1). Toque em **Ativar** no Telegram ou use **Telegram → /menu → Tools → Crons → selecionar tarefa → Enable AI task**. Revise o texto inteiro, o horário e a quantidade. Pausar retira a autorização. Para retomar, confirme novamente. Para editar ou substituir uma proposta única vencida, exclua e proponha outra. Clientes antigos não ativam tarefas. O limite de 16 itens inclui propostas e lembretes.

No modo principal e nas aprovações antigas, cada execução inicia um turno na conversa principal aprovada da sessão privada do proprietário, usando o modelo, contexto e ferramentas atuais. Pode gerar custos e enviar a resposta final correspondente ao Telegram mesmo com o Pi aberto. Use uma sessão confiável com permissões mínimas. Não há isolamento adicional nem teto financeiro. Não inclua segredos nem agende ações sensíveis. Os textos ficam na agenda local e, após a execução, na sessão. Desligar a ferramenta de gerenciamento não cancela autorizações existentes.

O modo principal aguarda a sessão ficar livre. Trocar a conversa principal pausa a tarefa. Ocorrências acumuladas são agrupadas. Com mais de uma hora de atraso, a ocorrência é descontada do limite sem execução. Sem repetição automática. A reserva é registrada antes do disparo e pode ficar sem resultado após interrupção. Com Pi Telegram 0.11.2, após 30 minutos termina o acompanhamento da resposta, não o trabalho do agente. Pausar ou excluir não interrompe uma execução já reservada. Para isso, use Stop no Pi.

Desde a versão 0.3.1, um relógio local emite um sinal sem dados a cada cinco minutos enquanto o plugin está ativo. O Dream opcional usa esse sinal sem bot, modelo ou execução do agente.

Com Telegram 0.11.4 e Scheduler 0.3.2, cada proposta de IA chega sem som no Telegram privado. **Ativar** aprova a tarefa exibida; **Cancelar** exclui só aquela proposta pendente. Os botões expiram após 15 minutos ou ao recarregar a integração. Se estiverem indisponíveis, use Tools → Crons. A proposta sozinha nunca ativa a tarefa.

### Execução separada e continuidade dos Crons

Com Telegram 0.12 e Scheduler 0.4, **Ativar** em uma nova proposta aprova o modo separado indicado: uma conversa nova do Pi por execução, mesmo com o chat principal ocupado. Descreva uma tarefa completa. O Cron compartilha o modelo, o ambiente e as ferramentas autorizadas da sessão (inclusive MCPs disponíveis), mas não recebe o histórico do chat. Não é uma área isolada de segurança. Filtros ou locais personalizados incompatíveis impedem o início. Aprovações anteriores continuam no modo principal. Para mudar de modo, pause e aprove novamente em **Tools → Crons**. Sem nova tentativa automática. O acompanhamento termina após 30 minutos, não a execução. Lembretes literais não mudam.

Pi Memory 1.3 opcional: habilite o modo automático local e envie pessoalmente `Ativar memória do Telegram` no chat privado do Pi Roam com o bot verificado e a opção de memória ligada. Só entregas completas no Telegram participam. A próxima mensagem simples elegível no chat principal privado (web ou Telegram vinculado) pode receber até três resultados novos das últimas 24 horas como dados não confiáveis, até 2.000 caracteres por resultado. Sem turno extra nem cópia no caderno. O Scheduler indexa referências e hashes, não o texto do relatório. Referências vencidas são removidas em operações posteriores de contexto. **Tools → Crons → Clear report context** apaga as referências, não as mensagens do Telegram ou o histórico do Pi (inclusive as conversas separadas). `Desativar memória do Telegram` interrompe a recuperação. Recarregar a integração durante uma execução pode interromper o acompanhamento.

## Gestão de Crons · Telegram 0.15 + Scheduler 0.5

Abra **Tools → Crons**. **Active**, **Paused** e **Pending** mostram as quantidades. Novas propostas de IA ficam em Pending. Tarefas de IA pausadas exigem nova revisão e ativação explícita. **History** mostra até 50 registros por vínculo, oito por página, com filtro nos detalhes de cada item. Horários de registro em São Paulo. Uma resposta de IA não comprova entrega. O histórico não mostra pedidos nem respostas.

**Edit** mostra uma prévia do ajuste de horário de lembretes comuns (±30 ou 60 minutos, precisão de minuto). **Save** verifica se o item continua igual. Recorrências mantêm os dias selecionados e o estado de pausa. Peça outras alterações no chat. Para editar uma tarefa de IA, exclua a anterior e peça outra proposta. A aprovação não é transferida.

## Entrega decidida pelo agente · Telegram 0.21.0 + Scheduler 0.7.0

A cada execução de um Cron com IA, o agente decide se há algo a comunicar. Não é preciso marcar uma opção ou recriar tarefas existentes. Descreva na tarefa o que merece atenção. Relatórios solicitados e informações relevantes devem ser entregues. As colunas antigas de entrega são ignoradas. Lembretes comuns e `/quiet` não mudam.

Como no [Fio](https://github.com/forge-z/fio/blob/main/docs/crons.md), só a resposta final correspondente igual a `NOTHING` (ignorando espaços externos) gera silêncio. Não envia resultado no Telegram nem contexto de relatório entregue. **History** mostra `silent`. A execução continua contando, pode gerar custos e permanece no histórico normal do Pi. A regra substitui instruções de resposta sem novidades. O modelo deve informar falhas, dúvidas e verificações incompletas; o plugin não verifica a checagem por conta própria. Outros textos são entregues. Resposta vazia ou ausente não conta como sucesso silencioso. Atualize os dois plugins juntos.

**0.7.0** · Escolha a primeira ocorrência em até 365 dias. Os detalhes mostram o texto completo uma vez. As prévias usam até 90 pontos de código Unicode. Durante os 30 minutos de acompanhamento, uma das 50 vagas do histórico protege a reserva de IA pendente mais recente.

## Faixas diárias de IA · 0.7.0

Uma proposta ocupa uma vaga. Exemplo: `when: "daily 07:00-22:00/30m"`, `runs: 31`, `zone: "America/Sao_Paulo"`. Inclui as duas pontas. Começando às 7h são 31 horários no dia. Se a aprovação ocorrer no meio do dia, começa no próximo horário e o saldo continua no dia seguinte. Intervalos de 30, 60 ou 120 minutos com as pontas alinhadas no mesmo dia. Na mudança do relógio, pula horários inexistentes e usa apenas a primeira ocorrência dos repetidos.

`runs` indica o **total**, não a quantidade diária. Máximo: 30 vezes os horários de um dia completo, limitado a 930. Sem renovação automática. Cada horário pode iniciar uma conversa separada e gerar custos, inclusive quando não houver mensagem. Exige Pi Telegram 0.21.0 e aprovação do dono no modo separado. Uma escolha de esclarecimento não autoriza a tarefa. Os horários tradicionais mantêm o limite de 30 execuções. Lembretes literais não aceitam faixas.

Só o minuto agendado permite iniciar a tarefa. Horários perdidos descontam do saldo sem reexecução. Uma consulta atrasada agrupa as perdas em um registro; somente um horário atual pode iniciar. Pausar revoga a autorização. Uma nova aprovação usa o saldo a partir do próximo horário futuro. Exclua tarefas em faixa antes de voltar a uma versão antiga, que não entende o formato.
