# Pi Goals

[English](README.md) · [Instalação](SKILL.md) · 0.3.0 · Pi Roam 1.12.0 + Pi Tasks 0.1.4

O agente principal pode trabalhar em uma lista revisada, uma etapa por vez. Vem desligado. Em sessão privada exclusiva do dono, crie uma única tarefa local ativa no Pi Tasks. Por exemplo, peça um plano de três etapas para revisar um texto fictício, sem iniciar o trabalho. Abra **Goals** na barra ou **Open Goals**, revise cada etapa, defina os limites e confirme **Review & start**. Nenhuma ferramenta do agente, mensagem no Telegram, tarefa agendada ou outra pessoa pode ativar a continuação. Fechar o painel não pausa a execução.

- Padrão: 3 turnos, 10 minutos e 60 mil tokens reportados. Faixas: 1–10 turnos, 1–60 minutos, 1.000–500.000 tokens. Um turno é uma entrada do agente e pode envolver várias chamadas ao modelo e às ferramentas. Tempo e tokens impedem o próximo envio, não o gasto dentro do turno. Uma rodada pode exceder ambos. A contagem soma entrada, saída, leitura e gravação de cache informadas na conversa principal ao fim de cada turno. Não equivale à fatura. Trabalho interrompido, subagentes e serviços externos não são contabilizados integralmente.
- Cada envio aparece como Pi Goals, inclui o plano revisado sem a nota e pede uma etapa segura. Só uma resposta final correspondente com `GOALS_CONTINUE` na mesma conversa privada permite continuar. Uma resposta normal com etapas pendentes, outra entrada, troca ou perda da tarefa, mudança inesperada de versão, falha de verificação ou envio incerto impedem a continuação. Sem repetição automática. O worker confere até 200 registros recentes; sem correspondência, para. Dois turnos consecutivos sem concluir uma etapa bloqueiam a execução. A conclusão é informada pelo agente, não verificada de forma independente.
- **Pause** impede novos turnos, mas o tempo continua correndo. **Resume** permite retomar após o turno atual, com o mesmo orçamento e plano. **Stop goal** retira a autorização para novos turnos. Use também o Stop do Pi para interromper trabalho já reservado. Reiniciar exige nova aprovação. Reiniciar o servidor ou recarregar o componente de servidor do Goals apaga a autorização em memória, sem cancelar trabalho já enviado. A tarefa e o histórico normal da conversa permanecem.
- Use apenas tarefas de baixo risco com as permissões mínimas necessárias. As instruções proíbem ações sensíveis, mensagens externas, ações destrutivas, compras, delegação e agendamento. Não são uma barreira técnica: o agente mantém as ferramentas e permissões da sessão. Não inclua segredos ou instruções não confiáveis. O servidor verifica acesso, conversa principal, modelo e tarefa antes do envio. Na mesma transação em que insere a mensagem, o worker verifica se a conversa continua livre e sem alterações. Serviços diferentes não compartilham uma transação. Não exige serviços ou credenciais extras.

Referência de projeto: [Goals de Rui Carmo](https://github.com/rcarmo/pi-roam-plugins/tree/47bc3441253fff0340a78dc7ba31afee8ca294dd/plugins/goals). Implementação independente. Barra lateral e controles de privacidade adaptados do Pi Browser (licenças MIT incluídas).

## Goals 0.2 + Telegram 0.17

Confira a primeira etapa pendente em Goals. O agente recebe instruções para verificar o trabalho anterior, salvar em Tasks uma nota curta sem dados sensíveis e registrar bloqueios com a informação necessária. O Proactive pode destacar uma tarefa bloqueada se o dono já conectou o Tasks. Nenhuma fonte ou alerta é ativado automaticamente. Dois turnos seguidos sem concluir uma etapa interrompem a execução. Avançar várias etapas num turno também interrompe a continuação. Resolva bloqueios no Tasks antes de uma nova aprovação. A lista sobrevive ao recarregamento; a autorização não.

Com um único vínculo privado verificado, **Telegram: completion or blocker only** é opcional, vem desligado e vale só para aquela execução aprovada. No máximo um aviso fixo após um turno correspondente concluído ou bloqueado. Sem título, nota, resposta do modelo, mensagens intermediárias ou botões. Silêncio, horário restrito, mudança de vínculo ou perda de acesso podem impedir o aviso. Não há nova tentativa. Limites, interrupções, parada manual e entradas alheias não geram esse aviso. A conclusão é informada pelo agente.

**0.2.1** · Respostas finais ausentes, interrompidas ou truncadas não confirmam conclusão, não iniciam outro turno nem geram aviso de encerramento.

**0.2.3** · Na barra lateral da sessão ou no menu do celular, abra **Tools** abaixo de Search quando houver dois ou mais atalhos compatíveis instalados. Um atalho sozinho continua visível diretamente. O grupo começa fechado e salva apenas a preferência de abrir ou fechar neste navegador, se o armazenamento estiver disponível.

## 0.3.0 · Verificação opcional pelo dono

Antes de iniciar, marque **Require owner evidence for success**. Defina um resultado verificável (por exemplo, “A exportação de teste contém 12 linhas”) e um prazo futuro de até 24 horas, no fuso do aparelho. O critério é privado, não uma instrução ao agente. Mantenha as instruções em Tasks. Nesse modo o Goals não envia aviso pelo Telegram. O prazo ou o limite de tempo, o que chegar primeiro, impede novos turnos. Pausar não estende nenhum deles.

- **Pending**: execução ativa ou pausada. A contagem indica apenas etapas declaradas. A última etapa correspondente encerra a execução como **Unverified**, sem comprovar sucesso.
- Confira o resultado original. Registre a fonte e o que observou, sem dados sensíveis. Use **Confirm criterion met** uma única vez, sem mudança na execução ou na lista. **Verified** registra sua avaliação e o horário, não uma verificação automática. Se o critério não foi cumprido, deixe sem confirmação. Isso não retoma o trabalho.
- **Unknown**: sem conclusão correspondente, inclusive por parada, interrupção ou limite. Confira o trabalho original. **Overdue** indica que o prazo venceu antes da confirmação. Confirmações tardias continuam identificadas. O prazo não é um lembrete.

Só a última revisão fica na memória do servidor até ser substituída, até o recarregamento ou até a limpeza uma hora após o prazo. Não há arquivo permanente de provas. O Pi Proactive 0.3+ pode exibir somente estado, prazo e atraso sob consulta. Os alertas existentes do Tasks e das pendências manuais são independentes.
