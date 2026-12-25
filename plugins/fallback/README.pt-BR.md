# Pi Fallback

[English](README.md) · v0.1.0 · Pi Roam 1.10.0 · [Instalação](SKILL.md)

Recupere **a resposta**, sem retomar a execução automática da tarefa. Em uma sessão privada do dono, abra **Tools → Fallback** (ou **Fallback** diretamente). O plugin não escolhe modelos, autentica contas, agenda tarefas nem envia mensagens ao Telegram.

1. Confira o que ficou pendente na conversa principal. Não reenvie o pedido. Verifique qualquer operação externa de resultado incerto.
2. Escolha outro modelo, com ID diferente, no seletor normal da conversa principal. Isso também muda o padrão da sessão para trabalhos futuros. Evite outras tarefas e alterações simultâneas.
3. Clique em **Refresh**. Confira o provedor e o modelo. **Review & continue** pede autorização para compartilhar o contexto, inclusive resultados das ferramentas, com esse provedor. Pode haver cobrança.
4. Veja a resposta na conversa principal e volte ao modelo anterior manualmente. Confira o que realmente foi executado antes de solicitar os próximos passos.

O `continue` nativo não cria outra mensagem de entrada. Exige uma única entrada do dono ou texto individual do Pi Telegram com identificação do dono e do pedido correspondente. Exclui Cron, Goals, filas, rodadas de ferramentas ambíguas e outros plugins. Analisa no máximo as 200 entradas mais recentes. Aceita sinais explícitos como `usage_limit_reached` e `Monthly usage limit reached`, não erros genéricos de taxa, cobrança, cancelamento ou avisos ambíguos do ChatGPT. Muitos erros de provedor não se qualificam.

O worker confere a falha, os resultados gravados, a conversa ociosa e o modelo aplicado na transação de retomada. Um marcador local guarda o número da retomada e o resumo criptográfico do destino. Mantenha o plugin instalado e ativo durante a recuperação. Pedidos de ferramenta são bloqueados e encerram a rodada; a resposta não é garantida. As regras nativas de novas tentativas e compactação continuam valendo. Não há troca automática: o Pi Roam 1.10.0 não aceita modelo exclusivo por `continue`, e trocar o principal afeta outros trabalhos.

Testes: `node --test *.test.mjs` com os simuladores do Pi Roam e o Pi Tasks da pasta vizinha. Não exige contas de provedores. Pi Tasks não é dependência de execução.
