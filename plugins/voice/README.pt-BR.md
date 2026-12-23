# Pi Voice

0.1 · Beta web

[English](README.md) · [Instalação](SKILL.md) · Pi Roam 1.10.0

Converse com o **mesmo agente principal**, sem um segundo assistente. Em sessão privada exclusiva do dono, abra **Voice** ou **Open Voice** por HTTPS. Sem Telegram, serviço extra, microfone em segundo plano, ferramentas para agentes ou conexão automática. Exige leitura e envio na sessão. Uma fala ativa por instalação.

1. Escolha OpenAI ou Mistral e insira a chave correspondente apenas no campo protegido. **Connect & list models** consulta `/v1/models` no provedor e filtra os identificadores compatíveis com os protocolos abaixo. Sem correspondência, a chave nova não é salva. A lista não garante cota nem acesso ao streaming. **Connection → Refresh models** repete a consulta. A chave em Pi Secrets e os identificadores compatíveis ficam disponíveis nas sessões privadas do mesmo dono. Use **Disconnect** antes de trocar a chave ou desinstalar. Em caso de dúvida sobre a remoção, revogue a chave no provedor.
2. Selecione o modelo, clique em **Start talking**, permita o microfone e espere **Listening**. **Finish** ou 55 segundos encerram a gravação. Revise e edite a transcrição. No modo padrão, só **Send to main agent** envia. O rascunho expira em três minutos. O remetente é o plugin Pi Voice, não a pessoa autenticada. As regras de aprovação continuam valendo.
3. **Play reply** usa uma voz local em português brasileiro, se o navegador oferecer. Caso contrário, leia o texto. Com voz local, **Hands-free call → Start call** pede confirmação separada para enviar automaticamente após pausas e ler as respostas. Use em local silencioso e privado, não para instruções sensíveis. Outras vozes, ruído e erros de transcrição podem gerar pedidos indevidos. A chamada alterna escuta e fala por até cinco turnos, sem falar e ouvir simultaneamente. Cerca de 12 segundos sem fala ou 55 segundos sem uma pausa encerram a chamada sem enviar a última gravação. A detecção usa volume, não identifica a pessoa. Reprodução, novas permissões de microfone e saída de áudio variam por dispositivo, especialmente no celular.
4. **End call**, ocultar a página ou fechar o painel interrompem a captura. Parar não desfaz um envio nem cancela o trabalho em curso. Confira a conversa antes de repetir. Só a resposta final correspondente é reproduzida. Após quatro minutos, veja o chat. Mudança de conversa principal, expiração ou perda de acesso interrompem o fluxo.

## Dados e custos

O áudio passa pelo Pi Roam e segue para o provedor via WebSocket do servidor em PCM mono. O plugin não grava arquivos de áudio nem salva rascunhos. Valem as políticas do provedor. Texto enviado e respostas ficam no histórico normal. A transcrição e o agente podem gerar custos, mesmo ao cancelar após começar a gravar. Defina limites no provedor. Não há teto em dólares no plugin. Nunca envie a chave no chat. Não há destinos personalizados, troca automática de provedor ou respostas geradas pelo modelo de voz.

- [OpenAI](https://developers.openai.com/api/docs/guides/realtime-transcription): `gpt-live-transcribe`, `gpt-realtime-whisper`.
- [Mistral](https://docs.mistral.ai/studio/audio/speech-to-text/transcribe-in-realtime): `voxtral-mini-transcribe-realtime-3`.

Só esses adaptadores foram implementados. Modelos que respondem por conta própria ficam fora da lista para manter um único agente. Interface e verificações de acesso adaptadas do Pi Browser (licenças MIT incluídas).
