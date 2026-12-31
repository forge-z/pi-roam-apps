# Pi Health

[English](README.md) · [Instalação e verificação](SKILL.md) · 0.3.0 · Pi Roam 1.12.0

Abra **Health** pela barra lateral ou pelo menu do celular (em **Tools** quando agrupado), ou use **Open Health** em uma sessão exclusiva do proprietário. **Os dois modos vêm desligados.** Abrir o painel apenas verifica se já há monitoramento. Só o proprietário pode ativá-lo, em cada sessão. Ambos os modos consideram apenas resultados novos da conversa principal, a partir da ativação.

- **Panel only → Start observing**: consulta a cada 30 segundos enquanto o painel estiver visível ou ao clicar em **Refresh**. Fechar o painel descarta os resultados e não ativa o monitoramento contínuo.
- **Start continuous monitoring**: aguarde **Last checked**. O servidor local volta a consultar 30 segundos após cada verificação, mesmo com o painel ou navegador fechado. Isso pode manter o worker da sessão ativo. Para ver os resultados, reabra Health na mesma sessão. **Refresh** mostra a última verificação, sem consultar o worker. Há um monitor por sessão, até quatro por Pi. O plugin não lista nem seleciona sessões automaticamente.
- Use **Stop & clear** no modo ativo antes de compartilhar. O monitoramento contínuo também para e apaga os dados se a sessão perder a privacidade, o proprietário perder acesso, a verificação falhar ou exceder 20 segundos, o agente ou a conversa principal mudar ou o componente do servidor for encerrado. Restaurar o acesso ou reiniciar o Pi não reativa o monitoramento. Se o painel perder a conexão, o estado é desconhecido. Reconecte e confira antes de presumir que parou.

## Consultar os recursos do servidor

Em **Pi server**, clique em **Check resources** para fazer uma medição com data e hora, mesmo com os dois modos de monitoramento desligados. Os números são do servidor do Pi, não do navegador, da máquina remota da sessão ou de um processo específico. A CPU indica o percentual de tempo ocupado nos núcleos em cerca de 250 ms. A RAM em uso inclui cache e corresponde à memória total menos a livre. O disco indica a fração de blocos ocupados no volume do sistema. Em contêineres, os valores podem refletir a máquina hospedeira e não os limites do contêiner. Dados ausentes ou inválidos aparecem como **Unavailable**.

Só o proprietário pode consultar esses dados, em uma sessão privada com o Health habilitado. O servidor confere o acesso antes e depois da leitura. O painel recebe apenas os percentuais arredondados e o horário, sem caminhos, nomes de dispositivos, listas de processos ou conteúdo de arquivos. Abrir o painel, clicar em **Refresh** ou monitorar ferramentas não aciona essa leitura. Clique de novo em **Check resources** para atualizar ou em **Clear snapshot** para descartar os dados. Fechar o painel também apaga a medição. Não há histórico nem consultas de recursos em segundo plano.

## Como ler o painel

- **Erros de ferramentas não confirmam indisponibilidade de serviços.** Só contam resultados de chamadas diretas de `read`, `write`, `edit`, `bash` e `codemode`. Um caminho errado pode causar falha em `read`. Já `codemode` pode terminar sem erro apesar de uma falha interna. O painel não mede chamadas internas, outras ferramentas, subagentes, agendamentos, disponibilidade de integrações ou contas.
- Dois erros consecutivos da mesma ferramenta em até 15 minutos abrem um incidente. Outras ferramentas não interrompem a sequência. Novos erros em até 15 minutos do anterior não repetem o incidente. Um resultado posterior sem indicação de erro registra a recuperação.
- **Unknown** indica falta de evidência, último resultado há mais de 15 minutos ou consulta atrasada mais de 60 segundos. A passagem do tempo não comprova recuperação. Se o servidor retomar com atraso ou o relógio voltar, o monitoramento contínuo marca uma lacuna e recomeça do fim da conversa.
- O worker examina até 200 novas entradas nativas do Durable por consulta, em ordem. Muito movimento ou uma aba oculta no modo **Panel only** pode deixar resultados de fora. Perda da referência, reinício da conversa ou dados inconsistentes interrompem a sequência e indicam uma lacuna. **Skipped** conta resultados excluídos ou inválidos encontrados, não os que ficaram fora da consulta.

## Privacidade e retenção

O servidor verifica o proprietário e o compartilhamento da sessão e do agente antes e depois de cada consulta. No modo contínuo, também acompanha alterações nessas permissões entre consultas. Só o servidor acessa o método do worker que seleciona metadados de `ToolResultEntry`: nome de uma lista fixa, horário e indicação de erro. O painel e o histórico do Health não recebem mensagens, argumentos, conteúdo dos resultados, identificadores de chamadas ou nomes personalizados.

O Health mantém em memória as contagens, o último sinal por ferramenta e até 30 registros de incidentes e recuperações por painel ou monitor. Só o servidor guarda as referências de leitura e de acesso. Não há banco de diagnósticos, ferramentas para o agente, chamadas de IA, sondagens de rede, notificações, novas tentativas nem dependência de outros plugins do catálogo. Limpar o Health não altera o histórico do Pi. O grupo Tools lembra apenas se ficou aberto ou fechado no navegador. Barra lateral e controles de acesso adaptados do Pi Browser (avisos MIT incluídos).

**Padrões pessoais.** Em **Your preferences → Preferences → Chat & project defaults**, abra a opção. Escolha **All chats** ou um projeto ou chat no caminho da página atual. **Inherit** remove só aquela exceção. Mostre as últimas 5, 10 ou 30 transições. Esse limite vale só para a tela. Não inicia o monitoramento, não altera a retenção nem combina sessões.

**Acesso local.** Instale uma vez. Em **Settings** do chat, da sessão do bot ou do projeto, escolha **Health access → Disable here**. A mudança vale só nesse local e abaixo dele, inclusive para novos chats. Para reativar, use **Disabled here → Enable** no mesmo local. A observação para e os resultados temporários são descartados. Para observar de novo, inicie outra coleta.
