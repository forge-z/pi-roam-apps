# Pi Usage

[English](README.md) · 0.1.7 · Pi Roam 1.12.0, Linux, conta de sistema privada. Desativado até a configuração. Mostra o **percentual consumido** informado pelo provedor, sem estimar pelo custo em tokens. Não acessa credenciais OAuth do Pi. Cada CLI usa seu próprio login, que pode ser diferente do Pi.

Abra o custo para ver barras monocromáticas, horário da leitura e renovações na hora do navegador. A integração depende da estrutura do painel do Pi 1.12 e pode sumir se ela mudar. Só o proprietário acessa a consulta web. Com o Pi Telegram 0.26.1, Status (`/status` ou menu) mostra as cotas disponíveis e renovações em horário de São Paulo. Ao ativar uma fonte, os indicadores também ficam disponíveis nos chats privados verificados do proprietário, salvo se ocultados no Telegram 0.26.1 ou superior. O Telegram mantém as mensagens enviadas. Sem novos botões ou ferramentas do agente.

## Configuração opcional

1. Com autorização, instale a pasta do plugin. Como usuário do servidor, crie `~/.pi-usage` (0700). Use apenas executáveis confiáveis em uma conta privada. Instale os clientes separadamente: o plugin não baixa programas nem faz login. Não envie credenciais ao agente.
2. **ChatGPT**: coloque o executável nativo verificado do [Codex](https://developers.openai.com/codex/app-server/) em `~/.pi-usage/codex` (0700), sem link simbólico ou script intermediário. Confira a configuração do cliente e entre interativamente com ChatGPT usando esse binário e o diretório padrão. Sob demanda, o plugin inicia `codex app-server` via stdio, verifica `account/read` e solicita `account/rateLimits/read` apenas para ChatGPT. Sem chamada de modelo. Limite de 5s e cache de dois minutos, inclusive para falhas. O cliente pode contatar a OpenAI e gerenciar seu login.
3. **Claude**: no [Claude Code autenticado](https://code.claude.com/docs/en/statusline), configure `statusLine` como `{"type":"command","command":"node /caminho/absoluto/claude-status.mjs"}` com caminhos absolutos confiáveis do Node e do script, entre aspas se necessário. Preserve as configurações anteriores e peça autorização antes de substituir uma linha existente. Isso muda a barra do cliente. O script lê JSON da entrada padrão, salva apenas percentuais e renovações válidos em `~/.pi-usage/claude.json` (0600) e imprime um resumo. Depende de o Claude Code emitir esses dados durante o uso. Sem consultas em segundo plano. Leituras expiram após 15 minutos.
4. Crie `~/.pi-usage/enabled.json` (0600) com `{"codex":true,"claude":true}` apenas para as fontes desejadas. Omita uma fonte ou use false para desativá-la. Apague o arquivo para desativar ambas. Remova o comando do Claude à parte para interromper as gravações; se desejar, apague a leitura salva. Reabra o custo ou atualize o Status. Janelas ausentes, expiradas ou incompatíveis ficam ocultas.

Execute `node --test *.test.mjs` com o pacote Pi correspondente e `tests/usage.test.mjs` a partir da raiz do repositório. Os testes usam dados e executável simulados. Confira as cotas reais em cada cliente autenticado.

**0.1.3** · Uma leitura pendente é descartada se a configuração das fontes for removida durante a consulta. Isso não ativa nenhum dos clientes.

**0.1.3** · O cliente do Codex informa a versão atual do plugin.

**0.1.4 · Padrões pessoais.** Em **Your preferences → Preferences → Chat & project defaults**, abra a opção. Escolha **All chats** ou um projeto ou chat no caminho da página atual. **Inherit** remove só aquela exceção. Mostre ou oculte as cotas no painel de custo da web. Isso não ativa nenhum cliente. O Status do Telegram é independente: no Telegram 0.26.1, `"usage":false` dispensa essa consulta na conta ou no bot.

**0.1.7 · Disable here.** Em um projeto ou chat, use **Settings → Usage access → Disable here**. Para voltar, use **Disabled here → Enable** no mesmo local. Bloqueia novas consultas pela web e pelo Status do Telegram 0.26.1 ou superior. As fontes da conta não mudam.
