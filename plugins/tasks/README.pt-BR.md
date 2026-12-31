# Tasks

O Pi Tasks acompanha um objetivo com até 20 etapas em ordem por sessão do Pi Roam 1.12.0. Não inicia trabalho em segundo plano, não agenda tarefas e não precisa de outro serviço. [English](README.md) · [Instalação](SKILL.md)

Peça: “Acompanhe a preparação do relatório em três etapas: roteiro, redação e revisão.” O agente cria o painel **Tasks** na sessão quando necessário. Abaixo do campo de mensagem aparecem a contagem e a próxima etapa. Expanda para ver a lista, a última nota e **Draft continuation**, que insere um pedido de retomada para você revisar, sem enviar. O painel mostra também o estado final. Pelo Telegram já vinculado à mesma sessão, peça o progresso ou a retomada em linguagem natural. Não há novos menus nem mensagens automáticas.

**0.2.0 · Kanban no Pi Roam 1.12.0.** Expanda o cartão de progresso e escolha **Open Kanban** ou abra o Tasks e alterne entre **Checklist** (padrão) e **Kanban**. Os dois mostram a mesma lista da sessão. Quem tem permissão de edição pode arrastar um cartão para uma coluna destacada ou usar os botões de destino pelo teclado ou por toque. Em telas estreitas, as colunas ficam uma abaixo da outra.

- **In progress** torna a etapa selecionada a atual. A anterior volta para **To do**. Só uma etapa fica em andamento por vez.
- **To do** coloca a etapa no fim da fila e a reabre se necessário. Só dá para adiar a etapa atual se houver outra para ocupar seu lugar.
- **Done** conclui só a etapa escolhida, sem marcar as anteriores. A última exige confirmação. Listas concluídas ou canceladas ficam disponíveis apenas para leitura. Em caso de pausa ou bloqueio, resolva o impedimento e escolha **Resume tracking** antes de mover os cartões.

A ordem, o progresso e a nota ficam sincronizados com a lista do agente. Se a lista mudar durante a edição, confira a versão atual antes de tentar de novo. Uma alteração manual pula uma revisão para que o Goals não a conte como avanço do agente. Conclua ou interrompa separadamente o trabalho aprovado antes de reorganizar a lista. Mover cartões não envia mensagens, não autoriza ações e não inicia nem interrompe agentes. **Tasks access → Disable here** também desativa o Kanban sem apagar a lista.

O agente coordenador usa `forge__tasks__board__plan` para consultar, iniciar, avançar, registrar um impedimento, pausar, retomar ou cancelar. O agente ou um editor marca cada etapa concluída; o plugin não verifica o trabalho. Cada alteração confere a versão atual. Um novo objetivo substitui o concluído ou cancelado, sem arquivo histórico. Mantenha um painel local por sessão. Se houver vários, a ferramenta não escolhe entre eles. Painéis de níveis superiores são ignorados. O agente principal e os subagentes compartilham o painel. O lembrete no contexto inclui apenas estado e contagem, sem instruções da tarefa.

**Pause tracking** e **Cancel tracking** alteram apenas a lista. Use Stop no chat para interromper o agente. Gerencie agendamentos separadamente. A tarefa e o pedido de retomada não autorizam ações sensíveis. Use sessões de confiança: valem as permissões nativas, inclusive em compartilhamentos. Leitores podem consultar e editores podem alterar. Não inclua segredos. Excluir o painel não apaga mensagens anteriores.

Na versão 0.1.1, o painel opcional Pi Proactive pode consultar a tarefa local com a permissão de leitura do dono. A integração não altera o plano, não fornece etapas ou notas e não envia títulos ao Telegram.

A versão 0.1.2 permite ao Pi Goals ler a lista local da sessão, sem a nota, com a permissão de leitura do dono. Essa integração não inicia trabalho por conta própria.

**0.1.4** · Se vários painéis locais tornarem a origem ambígua, o Proactive considera o Tasks indisponível sem apagar uma dispensa anterior.

**0.1.5** · O Tasks funciona em chats novos e existentes de um projeto. Assim como o agente, o Proactive e o Goals agora consultam apenas o painel da sessão. Um painel no Global ou no projeto não define um plano padrão nem impede o uso do plano local.

**0.1.5 · Padrões pessoais.** Em **Your preferences → Preferences → Chat & project defaults**, abra a opção. Escolha **All chats** ou um projeto ou chat no caminho da página atual. **Inherit** remove só aquela exceção. Mostre ou oculte o cartão de progresso. A lista local, as ferramentas do agente e o trabalho aprovado não mudam.

**0.1.9 · Desativar neste local.** Instale uma vez. Nas configurações do chat (inclusive a sessão de um bot) ou projeto, escolha **Tasks access → Disable here**. A mudança vale para todos nesse local e nos chats abaixo, sem afetar os demais. O cartão e a lista ficam ocultos. A ferramenta e o lembrete saem do contexto do agente, e Goals e Proactive deixam de receber a lista. Isso não interrompe o trabalho nem apaga o painel. Volte a exibir **Tasks access** para restaurar o uso com as mesmas permissões. Não exclua conteúdo nem desinstale o plugin para abrir uma exceção local.

No Pi Roam 1.12.0, **Inherit things** não controla a configuração protegida **Tasks access**. Para desativar o plugin, peça a um administrador que use **Disable here**. As permissões e a herança de conteúdo continuam valendo.
