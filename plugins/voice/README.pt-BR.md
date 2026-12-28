# Pi Voice

0.4.7 · Beta web

[English](README.md) · [Instalação](SKILL.md) · Pi Roam 1.12.0

Converse com o **mesmo agente principal**, sem um segundo assistente. Na conversa principal de uma sessão privada exclusiva do dono, toque no microfone ao lado de **Send** na versão web por HTTPS. Sem Telegram, serviço extra, microfone em segundo plano, ferramentas para agentes ou conexão automática. Exige leitura e envio na sessão. Uma fala ativa por instalação.

**Open Voice** abre o mesmo painel de **Tools → Voice** e mantém o rascunho que você já digitou no campo de mensagem do Pi. Abrir o painel não pede acesso ao microfone, não inicia uma chamada, não envia mensagem nem contata o provedor de voz. Escolha **Record & review** para gravar e revisar ou **Start call** para conversar sem usar as mãos.

No celular, se houver vários botões extras, procure em **More (⋯)** ao lado de Send. O atalho precisa da área lateral nativa da sessão e de acesso privado tanto na sessão quanto no agente. Não aparece na tela de nova sessão, nas abas de subagentes nem enquanto o acesso estiver em verificação. O comando **Open Voice** continua disponível se o Voice estiver habilitado na sessão.

**Test mic & speaker · local** pede para gravar três segundos da sua voz e reproduzi-los no próprio dispositivo. Sem chamadas ao provedor, transcrição, envio ou arquivo. Se não ouvir, confira a permissão do microfone, o volume de mídia e o Bluetooth antes de iniciar um turno pago.

1. Escolha OpenAI ou Mistral e insira a chave correspondente apenas no campo protegido. **Connect & list models** consulta `/v1/models` no provedor e filtra os identificadores compatíveis com os protocolos abaixo. Sem correspondência, a chave nova não é salva. A lista não garante cota nem acesso ao streaming. **Connection → Refresh models** repete a consulta. A chave em Pi Secrets e os identificadores compatíveis ficam disponíveis nas sessões privadas do mesmo dono. Use **Disconnect** antes de trocar a chave ou desinstalar. Em caso de dúvida sobre a remoção, revogue a chave no provedor.
2. Selecione o modelo, toque em **Record & review**, permita o acesso ao microfone e espere **Listening**. A gravação termina quando você toca em **Finish** ou após 55 segundos. Revise e edite a transcrição (até 4.000 caracteres). Você tem no máximo três minutos para enviar o rascunho de voz. Se ocultar a página, pode perder a transcrição e as edições. No modo manual, só **Send to main agent** envia a mensagem. Nos dois modos, a conversa principal precisa estar livre na hora do envio. Não há fila de espera. O remetente é o plugin Pi Voice, não a pessoa autenticada. As regras de aprovação continuam valendo.
3. **Play reply** usa uma voz local em português brasileiro, se o navegador oferecer. Caso contrário, leia o texto ou use a reprodução opcional do Live. Com voz local ou GPT-Live, **Start call** pede confirmação separada para enviar automaticamente após pausas e ler as respostas. Use em local silencioso e privado, não para instruções sensíveis. Outras vozes, ruído e erros de transcrição podem gerar pedidos indevidos. A chamada alterna escuta e fala por até cinco turnos, sem falar e ouvir simultaneamente. Cerca de 12 segundos sem fala ou 55 segundos sem uma pausa encerram a chamada sem enviar a última gravação. A detecção usa volume, não identifica a pessoa. Reprodução, novas permissões de microfone e saída de áudio variam por dispositivo, especialmente no celular.
4. **End call**, ocultar a página ou fechar o painel interrompem a captura. Parar não desfaz um envio nem cancela o trabalho em curso. Confira a conversa antes de repetir. Só a resposta final correspondente é reproduzida. Após quatro minutos, veja o chat. Mudança de conversa principal, expiração ou perda de acesso interrompem o fluxo.

**Voz na chamada.** Quando disponível, a voz local PT-BR é o padrão. Com GPT-Live, escolha **Reply voice** para optar pela Marin paga. Sem voz local, a chamada por GPT-Live requer confirmação da reprodução paga. Respostas longas ou sem áudio confirmado podem ser lidas localmente conforme o aviso inicial, somente para a resposta correspondente ainda autorizada. Caso contrário permanece o texto. **Mute & end call** descarta a fala em curso, sem desfazer envios ou cobranças anteriores. **Replay** reutiliza um trecho verificado em memória, sem novo envio ou cobrança de voz. Os trechos não são salvos. A resposta anterior fica disponível se a próxima escuta terminar em silêncio. Ocultar a página encerra a reprodução.

## Dados e custos

Fora do teste local, o áudio passa pelo Pi Roam e segue para o provedor via WebSocket do servidor em PCM mono. O plugin não grava arquivos de áudio nem salva rascunhos. Valem as políticas do provedor. Texto enviado e respostas ficam no histórico normal. A transcrição e o agente podem gerar custos, mesmo ao cancelar após começar a gravar. Defina limites no provedor. Não há teto em dólares no plugin. Nunca envie a chave no chat. Não há destinos personalizados nem troca automática de provedor.

- [OpenAI](https://developers.openai.com/api/docs/guides/realtime-transcription): `gpt-live-transcribe`, `gpt-realtime-whisper`.
- [Mistral](https://docs.mistral.ai/studio/audio/speech-to-text/transcribe-in-realtime): `voxtral-mini-transcribe-realtime-3`.

Somente os adaptadores listados são compatíveis. O agente principal redige a resposta. Interface e verificações de acesso adaptadas do Pi Browser (licenças MIT incluídas). A posição do atalho foi inspirada no [Voice mode](https://github.com/badlogic/pi-roam-voice/tree/3f6ba0f8657dcfe75f9c5135968b4db49070acfe). Ele usa o espaço nativo do Pi Roam e o painel do próprio Pi Voice, sem outro serviço de fala nem download de modelos.

## Realtime Voice · OpenAI GPT-Live 1.2

**Voice model** agrupa os modelos acima em **Transcription**. Se o catálogo da OpenAI incluir `gpt-live-1.2`, aparece também **Realtime Voice**. Atualize a lista ao trocar de versão. O Live usa WebSocket próprio, sem vídeo. A conversa alterna escuta e fala para preservar o agente principal; não é uma ligação simultânea irrestrita.

- Cada captura abre uma sessão Live com delegação ao cliente e `store: false`. Só os fragmentos da transcrição da entrada formam o rascunho. O Pi descarta a voz espontânea e ignora pedidos de delegação do Live. O Live não indica o fim da transcrição. O plugin acrescenta um segundo de silêncio e aguarda confirmação do encerramento. Pode faltar texto. Revise antes de enviar quando a precisão importar.
- Para a resposta correspondente do agente principal de até 240 caracteres, **Play with GPT-Live · Marin** pede confirmação antes de compartilhá-la com a OpenAI. A opção expira em 90 segundos. No modo sem as mãos com Marin, a confirmação inicial autoriza até cinco turnos. Cada leitura solicitada abre uma **segunda sessão Live cobrada separadamente**, mesmo se a reprodução falhar. Ela recebe a resposta curta, instruções de leitura e silêncio, sem microfone ou histórico adicional. Evite informações sigilosas.
- O plugin guarda em memória até 15 segundos de voz gerada por IA. Exige fala, 600 ms finais de silêncio, transcrição de saída igual ao texto (sem espaços externos) e encerramento confirmado. Divergências, eventos ausentes ou fala tardia bloqueiam a reprodução. Há espera, e até pontuação diferente pode resultar em texto apenas. A conferência da transcrição não verifica o áudio de forma independente. Confira dados importantes no chat. Fechar o painel interrompe a reprodução, mas não desfaz o envio. Uma desconexão pode deixar a cobrança final incerta.

[WebSocket Live](https://developers.openai.com/api/docs/guides/voice-websockets?api=live) · [Delegação ao cliente](https://developers.openai.com/api/docs/guides/live-delegation) · [Controle de reprodução](https://developers.openai.com/api/docs/guides/voice-server-controls?api=live#check-speech-before-playback)

**0.3.1** · A entrada Live termina após dez blocos de silêncio de 100 ms, sem um segundo temporizador concorrente. Isso não confirma a reprodução no aparelho.

**0.3.2** · Ao reabrir ou alterar uma conexão, o Pi tenta novamente limpar chaves do provedor. O servidor registra referências opacas, não o conteúdo dos segredos. A alteração no índice pode ocorrer antes da remoção no cofre. Após uma interrupção, confira o estado atual antes de repetir a operação. A limpeza preserva referências em uso e não recupera órfãos sem registro, inclusive se houver uma queda entre a criação no cofre e o registro.

**0.3.4** · Na barra lateral da sessão ou no menu do celular, abra **Tools** abaixo de Search quando houver dois ou mais atalhos compatíveis instalados. Um atalho sozinho continua visível diretamente. O grupo começa fechado e salva apenas a preferência de abrir ou fechar neste navegador, se o armazenamento estiver disponível.

**0.4.1 · Padrões pessoais.** Em **Your preferences → Preferences → Chat & project defaults**, abra a opção. Escolha **All chats** ou um projeto ou chat no caminho da página atual. **Inherit** remove só aquela exceção. Mostre ou oculte o microfone ao lado de Send. Tools → Voice continua disponível. A escolha não inicia nem interrompe a gravação, não escolhe provedor e não concede acesso.

**Acesso local.** Instale uma vez. Em **Settings** do chat, da sessão do bot ou do projeto, escolha **Voice access → Disable here**. A mudança vale só nesse local e abaixo dele, inclusive para novos chats. Para reativar, use **Disabled here → Enable** no mesmo local. O atalho do microfone desaparece e o turno de voz termina. Isso não desfaz envios nem cobranças. As chaves continuam disponíveis nas outras sessões. Reativar o acesso não inicia chamadas.
