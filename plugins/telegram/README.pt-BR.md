[English](README.md) · Português

# Pi Telegram 0.2.0

Continue a conversa principal de uma sessão do Pi Roam pelo Telegram. Um bot exclusivo por sessão e um usuário autorizado por bot. Apenas texto em chat privado. Não exige domínio público: usa long polling, sem remover webhooks existentes.

## Configurar no Linux (Pi Roam 1.10.0)

1. Instale a pasta `plugins/telegram` pelo gerenciador de plugins e confira se `forge.telegram` está ativo. Escolha uma sessão de confiança, com modelo funcionando e apenas as ferramentas necessárias.
2. Crie um bot exclusivo no @BotFather. Confirme seu ID numérico do Telegram, seu ID de pessoa no Pi e o ID da sessão. Use seus próprios IDs; não confunda a sessão com o projeto.
3. Em um terminal privado dentro do container, como usuário do Pi, entre na pasta do plugin e substitua os identificadores no comando abaixo. Ajuste o diretório se não usar a instância padrão.

```bash
bash configure.sh "$HOME/.local/share/pi/pis/default" ID_SESSAO ID_PESSOA ID_TELEGRAM
```

Digite o token **somente no prompt oculto**, nunca no chat ou no comando. Para usar um tópico já existente, informe seu ID numérico como quinto argumento. Sem ele, o bot aceita apenas mensagens sem tópico. Se necessário, indique o executável Node pela variável `PI_NODE`.

4. Aguarde dez segundos e envie `/start` ao bot. Isso confirma o Telegram, não o acesso à sessão. Feche as abas dessa conversa e envie uma pergunta pelo Telegram. Confirme que a resposta chegou. Abra a sessão no Pi Roam e repita o teste: a resposta deve chegar também ao Telegram, sem som. Mensagens iniciadas no navegador não são espelhadas. Uma aba aberta, mesmo em segundo plano, conta como presença.

## Cuidados e limites

- Quem controla a conta Telegram vinculada pode interagir com as ferramentas da sessão. A mensagem é identificada como entrada do plugin. O Pi verifica se a pessoa configurada pode ler e enviar. Não há login adicional pelo Telegram. Bots não usam criptografia de ponta a ponta.
- O token fica em texto simples em `server/forge-telegram/bots.json` dentro dos dados do Pi, com modo 0600. Proteja o volume e os backups: processos e agentes com acesso aos arquivos do mesmo usuário podem ler o token. Não use em ambiente compartilhado sem isolamento. Desative o plugin ou remova o vínculo no arquivo para desconectar. A configuração é relida a cada cinco segundos. Revogue tokens expostos pelo BotFather.
- Até 32 pares distintos. Não aceita grupos, encaminhamentos, mídia ou aprovações. Processa uma mensagem por vez por bot e espera até 15 minutos. Ao reiniciar, usa o estado salvo e depende da retenção de mensagens no Telegram. Prioriza não duplicar notificações: uma falha no envio pode perder a notificação. Confira o histórico do Pi. Erro 409: verifique webhook ou outra instância. Erro 401: verifique o token.
- Testes: `node --test *.test.mjs` com o pacote Pi Roam correspondente. A API do Telegram e o modelo são simulados nos testes. A validação com um bot real é feita no passo 4.

## Digitando e reações

O indicador de digitação é renovado a cada quatro segundos enquanto o agente trabalha. Respostas curtas como `ok`, `entendi`, `beleza` e emojis isolados podem virar uma reação nativa. Um emoji sozinho na primeira linha também pode acompanhar texto. Perguntas e pedidos explícitos comuns de resposta literal mantêm o texto. Se a reação falhar, a mensagem original é enviada.

Quando a API do Telegram entregar eventos de reação, um emoji novo da pessoa autorizada em uma resposta recente pode iniciar um turno. O plugin guarda em memória até 512 referências por bot, com trechos de até 160 caracteres, até o reinício. Ignora remoções, outras pessoas e mensagens desconhecidas. O recebimento de reações em chats privados depende do Telegram.

## Conversa (0.2)

As respostas citam a mensagem de origem quando possível. Se ela foi excluída, o Telegram pode entregar sem citação. Respostas curtas usam negrito, código em linha e blocos de código nativos. Acima de 4.000 unidades UTF-16 o texto é dividido sem formatação. Se o Telegram rejeitar a formatação (400), o bot tenta novamente em texto simples.

Até quatro textos autorizados consecutivos de até 512 caracteres, enviados em dois segundos e recebidos na mesma consulta, podem virar uma única entrada. Não há espera artificial. Comandos, respostas, reações e mudanças de usuário ou tópico interrompem o lote. A resposta cita a última mensagem. O checkpoint guarda o limite do lote, sem o conteúdo. Só respostas finais vinculadas são enviadas. Sem interrupção da sessão ou transmissão parcial.
