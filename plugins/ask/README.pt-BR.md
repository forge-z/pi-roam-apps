# Pi Ask

[English](README.md) · 0.1.2 · Pi Roam 1.12.0 · [Instalação](SKILL.md)

Quando uma escolha fizer diferença, o agente pode perguntar, por exemplo, “Qual formato? Lista / Tabela”. Na conversa principal privada, o dono escolhe ou toca em **Pular** abaixo do campo de mensagem. Se o pedido veio pelo Pi Telegram 0.23.1, a pergunta também pode aparecer com botões silenciosos no chat de origem. Um pedido pela web não gera cartão no Telegram. Sem bot, menu ou assistente adicional.

A ferramenta `forge__ask__tools__choose` recebe `question` (até 300 caracteres), `choices` (2 a 5 opções distintas de até 48 caracteres) e `language` (`pt-BR` ou `en`). Chame-a sozinha. Uma tentativa por pedido. Aguarda até dois minutos e devolve à mesma tarefa o número da primeira escolha, a partir de 1, e seu texto. O agente pode continuar com as ferramentas e o orçamento de modelo existentes. Pular, cancelar, perder acesso ou deixar expirar não concede permissão nem seleciona um padrão. Uma interrupção pode encerrar o turno sem resposta. Não reenviar automaticamente.

**Serve para esclarecer, não para aprovar.** As opções são dados gerados pelo agente. Não peça credenciais, pagamentos, publicações, mudanças de acesso ou consentimento. As aprovações continuam separadas. Sem agendamentos, subagentes ou sessões compartilhadas. Um marcador na conversa impede reenvio; a pergunta pendente e os códigos dos botões ficam em memória, sem banco próprio. O histórico normal e a retenção dos provedores continuam valendo. O Telegram recebe a pergunta e as opções nos turnos do Telegram e pode retê-las; a exclusão não é garantida. Use os botões em vez de digitar durante a espera. Outras mensagens ficam na fila. Se o toque ficar além das primeiras 100 atualizações, use a web. Recarregar pode invalidar o cartão.

## Ferramentas do agente · 0.1.2

Instale uma vez em **Global**. Chats e projetos atuais e novos herdam Ask, salvo quando **Inherit things** está desligado. Para desativar em um chat (inclusive na sessão de um bot) ou em um projeto e nos chats que herdam dele, abra **Settings → Agent tools → Ask** nesse local e escolha **Disable here** na opção herdada. Use **Enable** no mesmo local para reativar. Nada muda nos demais locais. Perguntas pendentes são encerradas sem uma escolha. O histórico e o pareamento do Telegram não mudam.

Em **Global → Settings → Agent tools → Ask**, defina o padrão. Para abrir uma exceção, acesse **Settings** no projeto ou na sessão (chat) e escolha **⋯ → Override here** na linha de **Ask**. A cópia começa com as opções herdadas. A partir do próximo pedido, vale o conjunto mais próximo, sem sincronizar mudanças posteriores do nível acima. Exclua só a cópia local para voltar a herdar.

**Ask a question with buttons** (`choose`) controla as perguntas com botões na conversa principal privada do dono. Não afeta perguntas por texto nem serve para aprovar ações.

**Agents pick their own tools** controla as ferramentas de configuração separadamente. O agente precisa de Admin para alterar as opções.

## Telegram

A integração opcional usa o canal local `forge.ask.telegram.v1` limitado ao turno verificado. Instale apenas plugins de servidor confiáveis. Na raiz, rode `node --test plugins/ask/*.test.mjs` e `node --test tests/ask.test.mjs` para a integração opcional. Somente dados simulados.
