# Exa

Painel nativo e ferramentas para o agente no Pi Roam 1.12.0. [Instalação e verificação](SKILL.md). Use apenas em **uma sessão privada e confiável**. O painel e o agente usam a mesma conexão. Abrir o painel não consome créditos da Exa.

[English](README.md) · Português · 0.3.13

## Desativar a Exa em um chat ou projeto

Basta instalar uma vez. Chats novos e existentes herdam **Exa access** de Global. No Pi 1.12, use **Disable here** explicitamente. O controle **Inherit things** não desativa esse acesso protegido por administrador. Nas configurações do chat ou projeto, o dono pode selecionar **Exa access → Disable here**. Isso vale também para bots desse chat e chats dentro do projeto. Para restaurar, use **Disabled here → Exa access → Enable** no mesmo local. Não exclua o painel nem desconecte a chave.

O atalho desaparece e o painel, as ferramentas e os novos pedidos ficam bloqueados ali. O Pi ainda pode listar o painel salvo. Para usar o painel padrão privado, a Exa precisa estar ativa tanto na origem quanto no chat que faz o pedido. Desativar a origem impede outros chats de usar essa chave. Reabra os outros chats para atualizar os atalhos. Os trabalhos já iniciados, as cobranças, o recebimento de webhooks assinados e o histórico continuam. Enquanto a origem estiver desativada, os alertas de monitores no Telegram ficam suspensos. Encerre os trabalhos remotos separadamente.

## Conectar

1. Peça ao agente para criar um único painel Exa na sessão. Abra **Tools** se aparecer e clique em **Exa** na barra lateral do Coding (no celular, no menu lateral). O painel local tem prioridade. Sem ele, o proprietário pode abrir o painel padrão configurado na sessão de origem a partir de qualquer chat privado exclusivo dele. Reabra a sessão após mudanças na configuração.
2. Crie uma [chave dedicada da Exa](https://dashboard.exa.ai/api-keys) com limites. Insira-a apenas no campo de senha do painel em uma conexão segura. **Nunca envie a chave pelo chat, Telegram, JSON, instruções ou repositório.** Não use chave administrativa. **Save key** salva no cofre; faça uma busca pequena para validar. A consulta pode consumir créditos.
3. Com um único painel utilizável conectado, as instruções da sessão orientam o agente a pesquisar a web pública primeiro na Exa. Não há interceptação global de rede nem alteração da pesquisa de conversas do Pi. O Telegram vinculado à mesma sessão pode pedir buscas em linguagem natural.
4. Em **Settings**, troque ou desconecte a chave. Revogue uma chave comprometida diretamente na Exa. Desconectar não interrompe tarefas e monitores remotos.

## Painel

- **Search:** busca rápida ou profunda, categorias, filtros por domínio e data, respostas com fontes e busca legada por similaridade. Exporte JSON localmente.
- **Agent:** inicie pesquisas, escolha o esforço, consulte andamento e eventos, interrompa, cancele ou exclua. Em **Advanced JSON**, use saída estruturada, orçamento, continuação de pesquisa, Browse e fontes Connect disponíveis no plano.
- **Websets:** prévia, criação, itens, pesquisas e enriquecimento. **Monitors:** agende pesquisas para o Pi ou outro webhook HTTPS público, configure monitoramento de páginas e consulte execuções. **Batches:** envie lotes, consulte o andamento e baixe os resultados. **More:** monitores de Websets, importações, webhooks, eventos e informações da equipe.
- Há formulários para as funções comuns e modelos JSON para as demais. Use `path` para IDs, `query` para parâmetros e paginação, `body` para o pedido e `beta` para o cabeçalho Exa-Beta. Em `answer`, por exemplo: `{"body":{"query":"Como funciona a energia das marés?"}}`. O catálogo mapeia 64 operações do [esquema público v2.0.0](https://exa.ai/docs/exa-spec.yaml), conforme o plano. Não inclui administração de chaves, streaming, envio de arquivos a URLs assinadas nem consulta automática de status. Confira o estado remoto sob demanda.

## Agentes e privacidade

No namespace `forge__exa__panel`, `make` cria, `search` pesquisa, `catalog` lista operações ou mostra um modelo e `request` executa com `json` em texto. O campo `panel` resolve ambiguidades. Trate páginas como dados não confiáveis. Se houver dúvida sobre uma operação, consulte o estado antes de repetir. Limites: pedido de 150 mil caracteres, resposta de 70 mil para agentes ou 800 mil no painel, 3 MB antes da leitura do JSON e 120 segundos.

A chave fica no cofre criptografado do Pi, vinculada ao painel. Além das permissões de edição, o servidor verifica a pessoa que conectou a conta ou o agente da sessão. **Quem consegue instruir o agente pode provocar gastos ou acesso a dados da conta.** O painel pede confirmação antes de alterações; `confirm: 1` no agente é uma declaração de intenção, não uma aprovação humana independente. A criação manual de monitores que exibe o segredo, webhooks e importações com URL de envio é exclusiva do painel. Proteja respostas completas e arquivos exportados. O plugin não mantém histórico de buscas; dados enviados chegam à Exa e resultados do agente podem entrar no histórico e no contexto do modelo. Use consultas públicas, conta restrita e [limites de gastos](https://exa.ai/pricing).

## Extract e monitores integrados

Em **Extract**, cole URLs públicas, uma por linha. Selecione texto, destaques ou resumo e, se quiser, force uma nova coleta. Para definir o esquema do resumo, use Advanced JSON.

**Monitors → Create Monitor** usa o primeiro domínio HTTPS público configurado. A Exa recebe esse endereço e o pedido. O plugin atende `POST /x/forge.exa/webhook` sem login; no proxy, permita somente essa rota e método, sem redirecionar ou modificar cabeçalhos ou corpo. Não altera DNS, proxy ou regras de login. Não usa relay. O [evento](https://exa.ai/docs/reference/monitors/webhooks/monitor-event) exige assinatura válida sobre os bytes originais (tolerância de 5 minutos, 1 MiB, 240 requisições/minuto por instância). Sincronize o relógio. Segredos ficam no cofre do Pi. Webhooks de Websets, destinos externos e monitores antigos não alimentam o painel local.

Após autorização explícita, `request` aceita `subscribe` com `confirm:1` e JSON `{"body":{"search":{"query":"tema público"},"trigger":{"type":"interval","period":"1d"}},"telegram":false}`. Não informe webhook. Há cobrança recorrente. `feed` lista os monitores locais ou aceita `{"id":"…"}` para o histórico (quatro execuções recentes para o agente). `alerts`, com `confirm:1` e `{"id":"…","enabled":true}`, habilita avisos de contagem ou falha, sem garantia de entrega, em um único chat correspondente verificado do Pi Telegram 0.23.1. Não há chamadas autônomas de modelo. O agente pode ler trechos não confiáveis a pedido.

Atualize o painel manualmente. Configuração, última previsão, resumos, links e trechos ficam armazenados localmente (20 eventos finais, até oito prévias cada, 512 identificadores recentes por monitor). As novas prévias omitem links com mais de 650 unidades UTF-16 para não abrir um endereço incompleto. Excluir na Exa preserva o histórico. O custo soma apenas chamadas que informam total desde a conexão/atualização, não a fatura. Confira List Monitors antes de repetir uma criação interrompida. **Pause ou exclua os trabalhos remotos antes de substituir/desconectar a chave ou apagar o painel**: essas operações apagam registros e chaves locais, não a cobrança remota. Se mudar o domínio público, atualize os destinos na Exa.

## Padrão opcional entre projetos

Com autorização do proprietário, defina `privatePanel` no `forge.exa.json` do servidor com o ID do painel Exa conectado pelo proprietário (não a chave). Remova a opção para desativar. Agentes em sessões privadas exclusivas do proprietário sem painel local podem usar `search`, `getContents`, `answer` e `findSimilar` em qualquer projeto. As consultas consomem créditos da conta selecionada. Use apenas consultas públicas. A configuração, as tarefas, os monitores e a gestão da conta continuam na sessão de origem. A chave não é copiada. Um painel local tem prioridade; sessões compartilhadas não podem usar a conexão padrão. Desconectar o painel interrompe as chamadas. Ao reconectá-lo, a nova chave vinculada pelo proprietário ficará disponível até a remoção da opção.

Para verificar o painel padrão sem enviar uma requisição HTTP à Exa, use a chamada genérica `request({operation:"search",json:"{}"})` em uma sessão privada exclusiva do proprietário, sem painel local. O erro local esperado é `A JSON body is required`. A ferramenta direta `search` exige `query` e monta o corpo da requisição.

**0.3.2** · O atalho de itens preenche o Webset selecionado no rascunho avançado. Confira antes de enviar.

**0.3.3** · Ao conectar, desconectar, cadastrar um monitor ou ler o feed do painel conectado, o Exa tenta novamente limpar chaves de API e segredos de webhook. O servidor registra referências opacas, não o conteúdo dos segredos. A alteração no índice pode ocorrer antes da remoção no cofre. Após uma interrupção, confira o estado atual antes de repetir a operação. A limpeza preserva referências em uso e não recupera órfãos sem registro, inclusive se houver uma queda entre a criação no cofre e o registro.

**0.3.6** · Na barra lateral da sessão ou no menu do celular, abra **Tools** abaixo de Search quando houver dois ou mais atalhos compatíveis instalados. Um atalho sozinho continua visível diretamente. O grupo começa fechado e salva apenas a preferência de abrir ou fechar neste navegador, se o armazenamento estiver disponível.

**0.3.6** · Novas prévias de monitores omitem links acima de 650 caracteres em vez de cortar a URL.
