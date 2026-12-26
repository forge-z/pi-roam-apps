# Pi Health

[English](README.md) · [Instalação e verificação](SKILL.md) · 0.1.0 · Pi Roam 1.12.0

Em uma sessão privada, abra **Health** na barra lateral ou no menu do celular (em **Tools** quando agrupado), ou use **Open Health**. Só o proprietário pode iniciar a observação em **Start observing**. O painel considera apenas resultados novos na conversa principal. Não há monitoramento permanente. Use **Refresh** ou deixe o painel visível para consultar a cada 30 segundos. **Stop & clear** ou fechar o painel descarta os resultados em memória. Pare antes de compartilhar a sessão.

## Como ler o painel

- Dois erros consecutivos da mesma ferramenta em até 15 minutos abrem um incidente. Resultados de outras ferramentas não interrompem a sequência. Novos erros em até 15 minutos do anterior não repetem o incidente. Um resultado posterior sem indicação de erro registra a recuperação. O painel guarda as últimas 30 transições entre incidentes e recuperações.
- **Unknown** indica falta de evidência, último resultado há mais de 15 minutos ou consulta atrasada. A passagem do tempo não comprova recuperação. Um erro após esse prazo inicia outra sequência.
- **Erros observados não confirmam indisponibilidade de um serviço.** Um caminho errado pode causar falha em `read`. Já `codemode` pode terminar sem erro apesar de uma falha interna. A cobertura se limita às chamadas diretas de `read`, `write`, `edit`, `bash` e `codemode` na conversa principal. Não mede chamadas internas, outras ferramentas, subagentes, agendamentos, serviços ou contas.
- O worker examina até 200 novas entradas nativas do Durable por consulta, na ordem de registro. Uma aba oculta ou muito movimento pode deixar resultados de fora. Perda da referência anterior, reinício da conversa ou dados inconsistentes interrompem a sequência e indicam uma lacuna. **Skipped** conta resultados excluídos ou inválidos encontrados, não os que ficaram fora da consulta. Se a verificação falhar por indisponibilidade do worker, mudança de conversa ou perda de privacidade, inicie a observação novamente.

## Privacidade

Não depende de outros plugins do catálogo. O servidor verifica proprietário e compartilhamento da sessão e do agente antes e depois de cada consulta. Só o servidor acessa o método do worker que seleciona metadados de `ToolResultEntry`: `toolName` de uma lista fixa, `timestamp` e `isError`. O painel não recebe textos, argumentos, conteúdo dos resultados, identificadores de chamadas nem nomes personalizados. O servidor mantém uma referência temporária por painel. Não há banco de diagnósticos, ferramentas para o agente, sondagens, consultas a contas, notificações, chamadas de IA nem ações automáticas. Limpar o painel não altera o histórico do Pi. O grupo Tools lembra apenas se ficou aberto ou fechado no navegador. Barra lateral e controles de acesso adaptados do Pi Browser (avisos MIT incluídos).
