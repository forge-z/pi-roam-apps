[English](README.md) · Português

# Pi Bot Inbox 0.1.0

**Exige o app Bot Inbox do Executor via MCP e Pi Telegram.** Monitora uma caixa privada e pode responder a recados diretos. O plugin não cria a caixa. Instale o [Bot Inbox do Executor](https://github.com/forge-z/executor-apps/tree/main/apps/bot-inbox) como app privado ou use a instalação existente. Não substitua um cadastro personalizado pelo exemplo público.

No Pi Roam 1.12.0, instale apenas a pasta deste plugin e o Pi Telegram 0.30.0. **Pi Scheduler não é necessário.** Vincule um chat privado e abra **/menu → Tools → Bot Inbox**. Com o MCP já conectado, escolha **Watch & reply** para monitorar e responder em um toque.

**Atualização:** se usava o monitor antigo, pare-o antes de atualizar o Scheduler para 0.13.0 e o Telegram. Confira os itens pendentes antes de ativar aqui. Este plugin usa armazenamento próprio, não importa autorizações e não processa o histórico. Uma versão antiga do Scheduler com monitor bloqueia o novo serviço. Excluir Bot Inbox na sessão ou no projeto suspende consultas, sem renovar a aprovação.

**Watch & reply** monitora e responde com um toque se o login atual do Executor já permite `<bot>.reply`. Caso contrário, **Enable + agent** só resume. Monitores antigos de resumo continuam sem responder até você escolher **Enable replies**. **Summaries only** desliga as respostas sem reiniciar o monitor nem cancelar trabalho iniciado. O agente é instruído a responder uma vez por recado direto ainda sem resposta, na conversa original. Não deve responder a réplicas, avisos gerais, canais ou decisões pendentes. São instruções ao modelo, não um isolamento técnico.

**Desligado por padrão.** A integração do Telegram já consulta o Bot Inbox localmente a cada cinco segundos, em média. Dentro da faixa aprovada, o Bot Inbox reserva uma consulta por minuto do relógio e acessa o Executor por HTTPS de saída. Não é preciso abrir uma porta pública, criar um webhook, instalar outro serviço nem chamar um modelo para consultar a caixa. Sem novidade, não há mensagem nem chamada de IA. O monitor é independente de `watch`, das faixas de IA e do exemplo local `botInbox`. Instalar, iniciar ou parar o monitor não converte nem pausa nenhum Cron.

### Antes de aprovar

**Já entrou no Executor?** No chat privado verificado do Telegram, abra `/menu` → **Tools → Bot Inbox**. Só o dono pode aprovar. Ao mostrar os dados da conexão do chat, o Pi pode se reconectar para listar as ferramentas, sem chamar nenhuma. O Pi não concede novos acessos.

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

`server/forge-bot-inbox/inbox.sqlite` é separado da agenda. Guarda o estado da aprovação e dos horários, identificadores resumidos, geração, posições e hashes dos eventos, sem credenciais nem textos. O horário é reservado antes da leitura; cursor, hashes e saldo de lotes são gravados antes do envio. Uma interrupção pode causar a perda do aviso. Registros vencidos ficam inativos e são limpos na inicialização ou na revisão. Proteja esse arquivo e não restaure aprovações ou cursores antigos em serviço.
