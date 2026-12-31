# Pi Usage

[English](README.md) · 0.2.0 · Pi Roam 1.12.0, Linux, conta de sistema privada. Desativado até a configuração. Mostra o **percentual consumido** informado pelo provedor, sem estimar pelo custo em tokens. Não acessa credenciais OAuth do Pi. Cada CLI usa seu próprio login, que pode ser diferente do Pi.

Abra o painel de custos para ver as barras monocromáticas e os horários da leitura e das renovações no fuso do navegador. A integração depende da estrutura do painel do Pi 1.12 e pode sumir se ela mudar. Só o proprietário acessa a consulta web. Com o Pi Telegram 0.26.1, Status (`/status` ou menu) mostra as cotas disponíveis e renovações em horário de São Paulo. Ao ativar uma fonte, os indicadores também ficam disponíveis nos chats privados verificados do proprietário, salvo se ocultados no Telegram 0.26.1 ou superior. O Telegram mantém as mensagens enviadas. Sem novos botões ou ferramentas do agente.

## Ritmo de consumo da cota · 0.2.0

O painel web mostra o percentual restante de cada janela informada. Quando a fonte informa a renovação e a duração (`windowDurationMins` no Codex ou `five_hour` / `seven_day` no Claude), também compara o uso com a parcela da janela já transcorrida. **pts/h** indica pontos percentuais consumidos por hora. Com essa média, o painel estima quando você atingiria o limite ou quanto usaria até a renovação. Por exemplo, 50% consumidos nas primeiras duas horas de uma janela de cinco horas equivalem a 25 pontos por hora. Nesse ritmo, faltariam duas horas para atingir o limite.

São **estimativas lineares**, não previsões do provedor. Pressupõem uma janela fixa que começa em zero e consumo constante. Limites móveis, picos ou atrasos nas leituras podem mudar o resultado. O cálculo usa o horário da leitura exibida, não o da reabertura do painel. Sem dados de tempo coerentes ou antes de completar um minuto de janela, não há projeção. O cálculo não usa custo em tokens, não grava histórico, não faz novas consultas nem acrescenta campos ao Telegram. As regras de atualização e autorização continuam iguais.

## Configuração opcional

1. Com autorização, instale a pasta do plugin. Como usuário do servidor, crie `~/.pi-usage` (0700). Use apenas executáveis confiáveis em uma conta privada. Instale os clientes separadamente: o plugin não baixa programas nem faz login. Não envie credenciais ao agente.
2. **ChatGPT**: coloque o executável nativo verificado do [Codex](https://developers.openai.com/codex/app-server/) em `~/.pi-usage/codex` (0700), sem link simbólico ou script intermediário. Confira a configuração do cliente e entre interativamente com ChatGPT usando esse binário e o diretório padrão. O painel e o Telegram compartilham um cache em memória que guarda os resultados do Codex por dois minutos, inclusive as falhas. Se a consulta não encontrar dados no cache, o plugin inicia `codex app-server` via stdio, verifica `account/read` e solicita `account/rateLimits/read` apenas para ChatGPT. Não envia prompts nem chama o modelo. Limite de 5 segundos. O cliente pode contatar a OpenAI e gerenciar seu login.
3. **Claude**: no [Claude Code autenticado](https://code.claude.com/docs/en/statusline), configure `statusLine` como `{"type":"command","command":"node /caminho/absoluto/claude-status.mjs"}` com caminhos absolutos confiáveis do Node e do script, entre aspas se necessário. Preserve as configurações anteriores e peça autorização antes de substituir uma linha existente. Isso muda a barra do cliente. O script lê JSON da entrada padrão, salva apenas percentuais e renovações válidos em `~/.pi-usage/claude.json` (0600) e imprime um resumo. O Usage lê apenas esse arquivo local. A leitura expira após 15 minutos e só se renova quando o Claude Code em execução fornece novos dados da assinatura. Não há consultas ao Claude em segundo plano.
4. Crie `~/.pi-usage/enabled.json` (0600) com `{"codex":true,"claude":true}` apenas para as fontes desejadas. Omita uma fonte ou use false para desativá-la. Apague o arquivo para desativar ambas. Remova o comando do Claude à parte para interromper as gravações; se desejar, apague a leitura salva. O painel de custos consulta as cotas ao abrir e a cada minuto enquanto estiver aberto. No Telegram, abra **Status** ou toque em **Refresh** para consultar de novo. Janelas ausentes, expiradas ou incompatíveis ficam ocultas.

Execute `node --test *.test.mjs` com o pacote Pi correspondente e `tests/usage.test.mjs` a partir da raiz do repositório. Os testes usam dados e executável simulados. Confira as cotas reais em cada cliente autenticado.

**0.1.3** · Uma leitura pendente é descartada se a configuração das fontes for removida durante a consulta. Isso não ativa nenhum dos clientes.

**0.1.3** · O cliente do Codex informa a versão atual do plugin.

**0.1.4 · Padrões pessoais.** Em **Your preferences → Preferences → Chat & project defaults**, abra a opção. Escolha **All chats** ou um projeto ou chat no caminho da página atual. **Inherit** remove só aquela exceção. Mostre ou oculte as cotas no painel de custos da web. Isso não ativa nenhum cliente. O Status do Telegram é independente. No Telegram 0.26.1 ou superior, `"usage":false` desativa a consulta às cotas. Para ocultá-las em todos os bots, confira as exceções: `"usage":true` definido no bot prevalece sobre o padrão `"usage":false` da conta.

**0.1.9 · Disable here.** Em um projeto ou chat, use **Settings → Usage access → Disable here**. Para voltar, use **Disabled here → Enable** no mesmo local. Bloqueia novas consultas pela web e pelo Status do Telegram 0.26.1 ou superior. As fontes da conta não mudam.
