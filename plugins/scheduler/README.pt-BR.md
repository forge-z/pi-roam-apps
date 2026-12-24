# Pi Scheduler

Lembretes locais persistentes para Pi Telegram 0.11.0 no Pi Roam 1.10.0, Linux e Node 26.15. A entrega de lembretes não usa IA nem exige outro token. Instale as duas pastas separadamente.

Na conversa do Telegram ou na sessão vinculada, peça “Me lembre de fazer uma pausa em 15 minutos” ou “Toda segunda às 9h, me lembre de revisar o plano”. O modelo usa `forge__scheduler__tools__reminders` para criar, consultar, editar, pausar, retomar e excluir lembretes de texto. Agentes com essa ferramenta na sessão vinculada podem gerenciar os lembretes desse chat. Use apenas sessões de confiança. Em `/menu` → Tools → Crons, consulte detalhes, pause, retome, confirme a exclusão ou veja History. Comandos antigos de `/agenda` continuam disponíveis.

Aceita intervalo relativo, data local, horário diário, dias úteis (segunda a sexta) e um dia da semana. Fuso padrão America/Sao_Paulo. Em mudanças de horário, recorrências avançam nos horários inexistentes e disparam uma vez nos repetidos; datas únicas ambíguas são recusadas. Até 16 itens por vínculo. Apenas recorrentes podem ser pausados.

O Telegram consulta a agenda a cada cinco segundos pelo canal interno forge.scheduler.telegram.v1, com vínculo verificado e acesso à sessão. Desativar qualquer plugin suspende entregas. Ao retornar, disparos atrasados do mesmo lembrete são agrupados em um só. A reserva antes do envio evita repetição, mas falhas não têm reenvio automático e cancelar não recolhe um envio iniciado. `/quiet` silencia. `server/forge-scheduler/agenda.sqlite` guarda em texto claro os lembretes, a última resposta de comando e 50 estados de entrega por vínculo. Proteja backups. Desvincular não apaga os dados. Sem interface web nesta versão.

## Tarefas com IA (0.3)

Exemplo: “Toda segunda às 9h, resuma as pendências desta conversa, quatro vezes.” A mesma ferramenta usa **propose** com `text`, `when` e `runs` (1–30, padrão 1). Toque em **Ativar** no Telegram ou use **Telegram → /menu → Tools → Crons → selecionar tarefa → Enable AI task**. Revise o texto inteiro, o horário e a quantidade. Pausar retira a autorização. Para retomar, confirme novamente. Para editar ou substituir uma proposta única vencida, exclua e proponha outra. Clientes antigos não ativam tarefas. O limite de 16 itens inclui propostas e lembretes.

Cada execução inicia um turno na conversa principal aprovada da sessão privada do proprietário, usando o modelo, contexto e ferramentas atuais. Pode gerar custos e enviar a resposta final correspondente ao Telegram mesmo com o Pi aberto. Use uma sessão confiável com permissões mínimas. Não há isolamento adicional nem teto financeiro. Não inclua segredos nem agende ações sensíveis. Os textos ficam na agenda local e, após a execução, na sessão. Desligar a ferramenta de gerenciamento não cancela autorizações existentes.

Se a sessão estiver ocupada, a tarefa aguarda. Trocar a conversa principal pausa a tarefa. Ocorrências acumuladas são agrupadas. Com mais de uma hora de atraso, a ocorrência é descontada do limite sem execução. Sem repetição automática. A reserva é registrada antes do disparo e pode ficar sem resultado após interrupção. Com Pi Telegram 0.11.2, após 30 minutos termina o acompanhamento da resposta, não o trabalho do agente. Pausar ou excluir não interrompe uma execução já reservada. Para isso, use Stop no Pi.

Desde a versão 0.3.1, um relógio local emite um sinal sem dados a cada cinco minutos enquanto o plugin está ativo. O Dream opcional usa esse sinal sem bot, modelo ou execução do agente.

Com Telegram 0.11.4 e Scheduler 0.3.2, cada proposta de IA chega sem som no Telegram privado. **Ativar** aprova a tarefa exibida; **Cancelar** exclui só aquela proposta pendente. Os botões expiram após 15 minutos ou ao recarregar a integração. Se estiverem indisponíveis, use Tools → Crons. A proposta sozinha nunca ativa a tarefa.
