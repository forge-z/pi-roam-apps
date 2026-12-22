# Pi Scheduler

Lembretes locais persistentes para Pi Telegram 0.9.0 no Pi Roam 1.10.0, Linux e Node 26.15. Sem IA na entrega, execução de comandos ou token adicional. Instale as duas pastas separadamente.

Na conversa do Telegram ou na sessão vinculada, peça “Me lembre de fazer uma pausa em 15 minutos” ou “Toda segunda às 9h, me lembre de revisar o plano”. O modelo usa `forge__scheduler__tools__reminders` para criar, consultar, editar, pausar, retomar e excluir lembretes de texto. Não executa tarefas autônomas. Agentes com essa ferramenta na sessão vinculada podem gerenciar os lembretes desse chat. Use apenas sessões de confiança. Em `/menu` → Tools → Crons, consulte detalhes, pause, retome, confirme a exclusão ou veja History. Comandos antigos de `/agenda` continuam disponíveis.

Aceita intervalo relativo, data local, horário diário, dias úteis (segunda a sexta) e um dia da semana. Fuso padrão America/Sao_Paulo. Em mudanças de horário, recorrências avançam nos horários inexistentes e disparam uma vez nos repetidos; datas únicas ambíguas são recusadas. Até 16 lembretes por vínculo. Apenas recorrentes podem ser pausados.

O Telegram consulta a agenda a cada cinco segundos pelo canal interno forge.scheduler.telegram.v1, com vínculo verificado e acesso à sessão. Desativar qualquer plugin suspende entregas. Ao retornar, disparos atrasados do mesmo lembrete são agrupados em um só. A reserva antes do envio evita repetição, mas falhas não têm reenvio automático e cancelar não recolhe um envio iniciado. `/quiet` silencia. `server/forge-scheduler/agenda.sqlite` guarda em texto claro os lembretes, a última resposta de comando e 50 estados de entrega por vínculo. Proteja backups. Desvincular não apaga os dados. Sem interface web nesta versão.
