[English](README.md) · Português

# Pi Memory

Crie um caderno nesta conversa ou compartilhe um caderno entre as sessões de um workspace. As notas ficam em uma tabela do plugin no Pi Roam, separadas do histórico. A captura automática é opcional e vem desligada. As regras locais não exigem outra chamada de IA. A revisão por IA é opcional e vem desligada.

Desde a versão 1.5.1, o painel fica em inglês. **Notes** mostra as notas, **Dream** revisa este caderno, **Telegram** controla o padrão separado dos bots privados para o proprietário e **Settings** reúne captura, detalhes avançados e transferência em JSON. Abrir uma seção não concede autorização.

[Instalar e verificar](SKILL.md) · Plugin `forge.memory` 1.8.0 · Pi Roam 1.12.0

> Crie um caderno nesta sessão. Lembre que o projeto usa português brasileiro. Mostre a nota e a origem.

Para compartilhar memórias de um projeto, crie o caderno no workspace do projeto e use o mesmo caderno nas outras sessões autorizadas. O caminho da pasta não define o escopo. Não há fusão automática entre cadernos.

Use `make` para criar, `remember` para salvar ou corrigir, `recall` para buscar e `forget` para excluir. A interface permite editar notas manuais e consultar o histórico. Cada caderno comporta 100 notas de até 500 caracteres. Em caso de conflito de revisão, releia antes de corrigir. [Referência das ferramentas](README.md#agent-tools).

Todos os leitores do caderno veem todas as notas. Editores podem alterá-las. Uma sessão compartilhada não é privada por pessoa. Não salve segredos: o filtro é parcial. A origem é declarada e não verificada. Apagar uma nota não apaga conversas nem backups.

## Como citar uma nota · 1.8.0

Em **Notes**, pesquise por palavras ou pela chave da nota. Filtre por tipo ou desative **Related** para ver só correspondências literais. Abra **Cite this note → Copy citation**. Cole a referência na busca do mesmo caderno para conferir a revisão. Se a nota mudou, mesmo que alguém tenha restaurado o texto antigo, a referência está desatualizada. Busque de novo e confira o texto antes de citar. Se a nota foi apagada ou é de outro caderno, a busca não abre outra nota no lugar dela.

A referência identifica o caderno, a chave, a revisão e o trecho da nota. Ela contém identificadores, **não o texto nem o rótulo de origem**. Compartilhe só com o público previsto. Ela não concede acesso, não comprova autoria nem confirma se a informação é verdadeira. O destaque abrange a primeira ocorrência de cada termo no texto original. Se a busca depender da chave ou da origem, se o resultado for uma sugestão relacionada ou se a busca estiver vazia, a referência abrange a nota inteira.

- `search`: informe `book` e `query`. A resposta traz o total e até dez notas atuais com chave, texto, revisão, tipo de correspondência, `citation` e intervalo `text.slice(start, end)` (unidades UTF-16, a partir de zero, sem incluir `end`). Use `offset` para paginar, `related: 1` para acrescentar sugestões e `kind` para filtrar: `all` (padrão), `manual`, `auto`, `episode` ou `procedure`.
- `resolve`: informe `book` e a `citation` exata. Só `current` retorna a nota em `hit`. `stale` (revisão antiga), `missing` (nota ausente), `wrong-book` (outro caderno) e `invalid` (referência inválida) não retornam conteúdo.

A consulta manual é local e limitada a **um** caderno acessível, mesmo com a captura desligada. Não inclui histórico de revisões, configurações `memory.*`, decisões privadas, dados dos bots privados nem transcrições. As permissões de leitura e o controle **Memory access** continuam valendo. Não há novo índice, importação, chamada de IA nem mudança na captura, nos vínculos com projetos, na recuperação automática ou no Dream. O modelo da sessão pode ver os resultados das ferramentas.

## Preferências automáticas (0.2.0)

Ative apenas com consentimento em um caderno local de uma sessão privada. A nota de controle `memory.auto` contém `on:<id da pessoa>` e ocupa uma vaga. Leitores veem a configuração e editores podem alterá-la. Apague a nota para pausar captura e recuperação sem perder os fatos anteriores. Gravações automáticas permanecem locais. Veja abaixo como consultar o projeto.

Só novas mensagens diretas simples da pessoa configurada são analisadas. O vocabulário é limitado: por exemplo, “Prefiro respostas curtas e diretas.” ou “Meu editor é Neovim”. Uma nova preferência reconhecida corrige a anterior da mesma categoria. Até quatro trechos relevantes de 220 caracteres podem ser enviados ao modelo, inclusive de notas manuais. Não há leitura retroativa nem resumo externo.

Correções como “Corrigindo: agora uso Neovim como meu editor.” atualizam a mesma categoria. O reconhecimento de assunto recupera, por exemplo, `os: Linux` para “Qual meu sistema operacional?”. São regras locais, não uma revisão por IA.

## Revisão opcional por IA (0.3.0)

Com `memory.auto` ativo em um único caderno local, envie uma mensagem isolada no chat do Pi Roam:

- `Pi Memory: IA on` fixa o modelo atual. `Pi Memory: IA on PROVEDOR MODELO` fixa um modelo já carregado, listado pela ferramenta `models`. Uma escolha inválida não altera a anterior. Confira a nota `memory.ai` com `recall`.
- `Pi Memory: IA off` desativa a revisão, sem desligar as regras locais ou apagar os fatos. Remover `memory.auto` pausa os dois modos. Remova também `memory.ai` se não quiser retomar a IA ao reativar as regras.

Depois da resposta, pode haver **uma chamada extra paga** por turno elegível. O provedor recebe a frase inteira, não a conversa nem as notas antigas. O limite é de 256 tokens de saída e oito segundos. Filtros não identificam todos os dados sensíveis. Não envie segredos. Use apenas em sessões privadas com pessoas e provedores de confiança.

A IA classifica uma afirmação de 15 a 220 caracteres ou a descarta. Só a frase original pode ser gravada. Uma nova afirmação aceita substitui o fato automático da mesma pessoa e categoria, sem alterar notas manuais. Projetos diferentes na mesma sessão podem se confundir. Confira e apague notas incorretas. Não há varredura retroativa. Entradas de plugins (incluindo Telegram), comandos para vincular ou desvincular o Telegram, múltiplas entradas, anexos, turnos longos e preferências já reconhecidas localmente não passam pela revisão. O filtro local descarta mensagens com `?` ou `¿`. Perguntas sem esses sinais podem chegar à IA.

## Episódios, revisão, busca e procedimentos (0.4–0.7)

Envie os comandos em mensagens isoladas no Pi Roam com `memory.auto` ativo. Não é preciso ativar a IA. Confira com `recall`: mensagens inválidas ou cadernos cheios podem não gerar aviso.

- **0.4** `Pi Memory: episódio Migramos o ambiente de testes para PostgreSQL.` salva a descrição com data, autor e ID da entrada confirmada pelo Pi Durable. Não copia o histórico. Cada episódio ocupa uma vaga.
- **0.5** `audit` sugere pares de notas manuais repetidas ou com o mesmo prefixo `tema:` ou `tema=`. Confira as revisões e confirme as duas chaves e o texto antes de usar `merge`. A operação reescreve `keep` e apaga `drop` na mesma transação. As chaves substituem as origens anteriores. Não há desfazer. A confirmação é uma orientação ao agente, não um diálogo obrigatório.
- **0.6** `recall` com `related: 1` acrescenta resultados relacionados após os literais. A recuperação automática também usa similaridade de cosseno em um vocabulário técnico local português/inglês. Não usa embeddings nem entende qualquer assunto.
- **0.7** `Pi Memory: procedimento deploy rodar testes -> publicar -> verificar` registra um roteiro. Use um nome curto sem acentos e de 2 a 6 passos (90 caracteres por passo, 220 no total formatado). Repita para atualizar. Roteiros são lembretes, não permissões para executar ações.

## Memória de projeto (0.8)

Na consulta manual, `recall` pode buscar notas em qualquer caderno acessível com permissão de leitura, sem `memory.auto` nem vínculo com o projeto. Para a consulta automática, vincule um caderno criado por um editor autorizado no projeto imediatamente acima da sessão. Confira a origem e quem pode ler antes de vinculá-lo. Não use um caderno global. O plugin não concede permissões. Com `memory.auto` ativo, envie no Pi Roam:

- `Pi Memory: project ID_CADERNO` vincula o caderno herdado à sessão em `memory.project`. Repita por sessão. Trechos de notas manuais do projeto podem chegar ao modelo. Chaves locais prevalecem e os resultados locais vêm primeiro, dentro do limite total de quatro. A captura automática continua local.
- `Pi Memory: promote CHAVE REVISÃO ID_CADERNO` copia uma nota manual para o caderno vinculado se houver acesso de escrita e a chave estiver livre. Confira o texto e o destino. A cópia é independente e visível a todos os leitores. O original permanece local.
- `Pi Memory: project off` remove o vínculo, não as cópias nem permissões. Pausar a captura local pausa a consulta automática. Verifique com `recall`: comandos inválidos ou sem acesso podem ser ignorados.

## Ranking local (0.9)

`recall` mantém os resultados literais primeiro, dos mais recentes aos mais antigos. Com `related: 1`, acrescenta sugestões ordenadas por BM25, semelhança de grafia e conceitos bilíngues. Por exemplo, `arquitetrua` encontra `arquitetura` e `monitoring` encontra `monitoramento`. A recuperação automática usa o mesmo cálculo, priorizando preferências e notas locais. O BM25 e a correção usam até 32 termos distintos. Palavras de 5 a 32 letras aceitam uma edição ou troca de letras vizinhas. Confira os resultados: termos parecidos podem ter sentidos diferentes.

A frequência é a de termos na chave e no texto, não a de acesso. A data da última gravação dá até 8% de bônus aos resultados relevantes, reduzido à metade após 30 dias. A busca não exige histórico de uso, embeddings, chamadas externas nem migração. O contexto automático inclui até quatro notas de 220 caracteres cada. O JSON escapado tem limite de 1.200 unidades UTF-16, não tokens. Se uma nota não couber, o plugin a ignora e ainda tenta incluir as menores entre as quatro primeiras.

## Revisão e restauração (0.9.5)

- `audit` sugere pares com redação semelhante ou possível contradição e lista notas manuais sem edição há 90 dias. São indícios, não certezas. O mesmo deslocamento pagina as duas listas, dez itens de cada vez (`total` e `staleTotal`). Nada é apagado ou mesclado automaticamente.
- Para revisão opcional, configure `memory.review` como `weekly:<id da pessoa>` no caderno automático local. Após sete dias, a próxima mensagem comum elegível inclui as contagens não nulas no contexto do modelo, sem chamada extra. Não é uma notificação agendada. Apague essa configuração para parar.
- **Privacidade:** cada nota manual mantém até cinco versões anteriores no próprio caderno, visíveis a todos os leitores atuais e futuros. A busca normal não inclui esse histórico. Não há recuperação retroativa nem histórico das chaves reservadas. Use `history` e, após confirmação, `restore` com `book`, `key`, revisão atual (`expected`) e revisão anterior (`previous`). A restauração grava texto e origem como nova revisão se forem diferentes. `forget` remove a nota e o histórico do caderno. A mesclagem mantém o histórico da chave preservada e descarta a outra chave com todas as versões. Exclusões não podem ser desfeitas. Backups e conversas são independentes.

## Interface do caderno (1.0)

Abra o caderno no Pi Roam para pesquisar, revisar sugestões, consultar o histórico ou baixar as notas manuais em JSON. Editores podem criar e editar notas manuais, restaurar versões, excluir notas, ativar ou remover a captura local e a revisão semanal e colar JSON para importar. A escolha do modelo continua exigindo um comando direto no chat da sessão; a tela mostra a configuração e o comando. Reativar a captura pode retomar a IA e os vínculos de projeto anteriores. Use somente em sessões de confiança.

Formato: `{"version":1,"notes":[{"key":"demo.nota","text":"Exemplo"}]}`. Todas as chaves devem ser novas. Um item inválido cancela o lote. Limites: 320 mil unidades UTF-16 (preserva a ordem da exportação) e 100 notas contando as existentes. O arquivo não é um backup completo: contém apenas chaves e textos manuais atuais, sem histórico, origem ou configurações. O JSON não é criptografado. Importe apenas dados confiáveis. Em caso de conflito, confira a revisão atual antes de editar outra vez.

## Telegram opcional (1.1)

Veja [opções do Pi Telegram](../telegram/README.pt-BR.md#controles-e-opções-da-versão-09). Habilite os metadados de memória no bot ou por meio de `memory-default.json`. O arquivo só habilita os metadados, sem conceder autorização. No Pi Roam, vincule um caderno individualmente ou, se for o proprietário, ative **Telegram → All bots**. Apenas textos individuais originais acionam regras de preferência e recuperação local. Sem revisão por IA ou recuperação automática do projeto para mensagens do plugin. Quem controla a conta vinculada pode interagir com o agente.

## Retomar uma conversa

Com a memória local ativa, envie uma mensagem isolada: **Guarde que o painel usa um único chat.** ou **Guarde na memória: o painel usa um único chat.** O trecho depois do pedido vira um episódio da sessão, não uma instrução. O agente recebe o resultado da gravação. Repetições idênticas da mesma pessoa não ocupam outras vagas. Se o caderno estiver cheio, nada é removido. Use uma frase de 15 a 220 caracteres depois do prefixo, sem segredos. Os filtros são conservadores. Não há revisão extra por IA, dedução de decisões a partir de conversas comuns nem leitura retroativa do histórico.

Pergunte **Onde paramos?** ou **O que decidimos?** para incluir até três dos seus episódios mais recentes no contexto, do mais novo ao mais antigo, dentro do limite habitual. Perguntas específicas usam busca por relevância. Os episódios ficam separados do histórico e não são um relatório completo das tarefas.

Para vincular ou desvincular um caderno por comando, é preciso ter um único caderno local com permissão de escrita e captura ativa para você. Para criar o vínculo, envie `Ativar memória do Telegram` em uma mensagem isolada no chat web do Pi Roam. É preciso haver uma única conexão verificada com memória habilitada para você e para a sessão. O vínculo vale só para o bot e a conta atuais, sem acompanhar trocas futuras. O bot não pode conceder acesso a si mesmo.

Para desvincular, envie `Desativar memória do Telegram` no mesmo chat web. O comando pode pausar o padrão da conta para este bot antes de verificar o caderno. Se a captura local estiver pausada, o comando não remove o vínculo individual. Para removê-lo sem reativar a captura, abra o caderno com permissão de edição, escolha **Settings → Individual Telegram link → Remove** e confirme. O caderno é preservado. Confira **Telegram → All bots** separadamente: remover o vínculo não revoga o padrão da conta.

## Dream · revisão guiada opcional (1.5)

Uma pessoa com permissão de edição ativa **Dream → Enable & review** no caderno para revisar imediatamente. Com o Pi Scheduler 0.3.1 ou superior ativo, a revisão diária ocorre na primeira verificação de cinco minutos a partir das 3h de São Paulo, mesmo sem Telegram. Não repete dias perdidos. Sem Scheduler, use **Review now**. **Review settings → Turn off & clear report** desativa e apaga o relatório.

Só ficam salvos a data e os totais da última revisão: notas manuais atuais, pares duplicados, possíveis conflitos, pares semelhantes e notas com 90 dias ou mais. Leitores veem o relatório, inclusive via `audit`. A lista atual pode mudar após edições. Não lê conversas, histórico, preferências, episódios, procedimentos ou outros cadernos. Não chama modelos, não envia alertas nem altera notas. A revisão semanal e a IA paga continuam independentes.

Com o Dream ativo, abra as sugestões atuais no próprio painel. Filtre os pares ou avance por páginas. Possíveis conflitos aparecem primeiro. Além do texto, as regras locais comparam termos técnicos em português e inglês, negações e números. São pistas, não certezas. Notas com 90 dias ou mais podem ser abertas para edição. A idade não implica erro. Com o Dream desligado, a Revisão original continua disponível.

Quem edita escolhe a chave a manter e confere o texto final. Textos idênticos aparecem uma vez no rascunho. Notas relacionadas podem ser unidas literalmente com separador, sem cortes. Em possíveis conflitos, diferenças apenas de maiúsculas ou combinações longas demais, o campo começa vazio. Rascunhos temporários se perdem ao navegar ou mudar de filtro. **Review merge…** pede confirmação do texto e das duas chaves. A união confere as duas versões e remove definitivamente a outra chave e seu histórico. Não há como desfazer. O Dream nunca confirma uma união, não amplia permissões e não acessa as memórias isoladas dos bots.

### Execução separada e continuidade dos Crons

Com Telegram 0.12 e Scheduler 0.4, **Ativar** aprova o modo exibido no cartão. Para **Conversa separada a cada execução**, o equivalente no menu é **Tools → Crons → Pending → escolha a tarefa → Enable separate + context**. Já **Enable AI task** usa a conversa principal e seu histórico. Nas faixas diárias de IA, só há modo separado.

Cada execução separada abre uma conversa nova, mesmo com o chat principal ocupado. Descreva uma tarefa completa. O Cron compartilha o modelo, o ambiente e as ferramentas autorizadas da sessão (inclusive MCPs disponíveis), mas não recebe o histórico do chat. Não é uma área isolada de segurança. Filtros ou locais personalizados incompatíveis impedem o início. Aprovações antigas no modo principal permanecem nesse modo. Para mudar de modo, pause e aprove novamente em **Tools → Crons**. Sem nova tentativa automática. O acompanhamento termina após 30 minutos, não a execução. Lembretes literais não mudam.

A consulta opcional aos relatórios usa o vínculo individual com captura local ativa (Pi Memory 1.3) ou o padrão **All bots** ativo para um bot privado elegível (Memory 1.4 + Telegram 0.13). O vínculo individual tem prioridade. Só entram relatórios de execuções separadas entregues por completo no Telegram. A próxima mensagem simples elegível no chat principal privado (web ou Telegram vinculado) pode receber até três resultados novos das últimas 24 horas como dados não confiáveis, até 2.000 unidades UTF-16 por resultado. Sem turno extra nem cópia no caderno. O Scheduler indexa referências e hashes, não o texto do relatório. Referências vencidas são removidas em operações posteriores de contexto. **Tools → Crons → Clear report context → Clear context** apaga as referências, não as mensagens do Telegram ou o histórico do Pi (inclusive as conversas separadas). Recarregar a integração durante uma execução pode interromper o acompanhamento.

### Uma autorização para os bots privados (Memory 1.4 + Telegram 0.13)

O padrão começa desligado. No Pi Roam web, o proprietário abre um caderno do Pi Memory em uma sessão privada vinculada ao Telegram. Em **Telegram → All bots**, confira o final da conta, escolha **Enable for all bots** e confirme. Só o proprietário pode autorizar no painel web. Vale para bots privados verificados, atuais e futuros, do mesmo proprietário e da mesma conta do Telegram, com metadados de memória habilitados. Grupos, sessões compartilhadas e vínculos ambíguos ficam fora. Cada bot elegível usa um armazenamento local separado por sessão, bot, conta e tópico. Não precisa de caderno, `memory.auto` nem vínculo individual. Não há caderno compartilhado entre bots nem importação de notas. Se houver vínculo individual em um caderno local com permissão de escrita, ele tem prioridade mesmo com a captura pausada.

Novas mensagens de texto individuais do Telegram podem guardar preferências reconhecidas e notas seguras pedidas explicitamente (100 entradas por vínculo), além de consultar itens relevantes. Sem varredura retroativa, acesso ao projeto, revisão paga ou Dream.

No painel do proprietário, **Pause default here** e **Resume default here** pausam e retomam o uso do padrão só neste vínculo. **Turn off default** desativa o padrão da conta, mas preserva as notas e os vínculos individuais. **Turn off and erase all bot notes** apaga as memórias herdadas do proprietário, não o histórico nem os cadernos. Proteja os backups do servidor.

## Lembranças e Dream · 1.6

Na recuperação automática e na retomada da conversa, episódios pessoais com texto idêntico contam uma única vez. A comparação ocorre depois de conferir o autor e antes de encurtar o texto. Chaves manuais diferentes continuam separadas. Se um resultado não couber após a formatação, outro menor entre os quatro primeiros ainda pode entrar no mesmo limite de 1.200 caracteres. Nenhuma nota é apagada ou reescrita.

O Dream pode sinalizar estados opostos (como obrigatório e opcional) e mudanças de unidade de tempo (como “Prazo de entrega 2 dias” e “Prazo de entrega 2 semanas”) sobre o mesmo assunto, em português ou inglês. São pistas para revisão, sem conversão de unidades. Em possíveis conflitos, não sugere um texto substituto. A comparação se limita a notas manuais do caderno, sem ler memórias privadas dos bots ou conversas. Não há novas permissões, chamadas de IA ou fusões automáticas.

**1.6.2** · A revisão opcional por IA exclui comandos de consentimento da memória do Telegram e confere o caderno novamente antes de chamar o modelo.

## Decisões privadas · 1.7.1

Como proprietário do Pi, abra um caderno criado na sua **sessão privada** e escolha **Decisions → New decision**. Informe uma chave curta (por exemplo, `storage`), a decisão, o motivo, as alternativas rejeitadas (ou “Nenhuma”) e uma evidência ou fonte. Confira em **Review… → Confirm save**. O servidor registra data e revisão. A fonte é declarada por você, não verificada. Não inclua segredos. O plugin não extrai esses registros de conversas, raciocínios, notas ou fontes externas.

- Pesquise em **Decisions** sem ativar a captura. A tabela separada vincula os registros ao proprietário, à sessão e ao caderno. Compartilhar a sessão, o agente ou o caderno bloqueia o acesso. Mover o caderno não transfere os registros. Eles ficam fora das ferramentas de notas, transferência JSON, Dream, promoção ao projeto e consulta por Telegram.
- Para consultar após uma compactação, com captura local ativa para você somente nesse caderno da sessão, envie **`Pi Memory: decisão storage`** como mensagem isolada no chat principal privado do Pi Roam. Só a versão ativa atual entra nessa solicitação ao modelo, como dado histórico não confiável (JSON de até 1.200 unidades UTF-16), nunca regra ou autorização. Não há chamada extra. O provedor pode ver o conteúdo e a resposta pode citá-lo. Desativar a captura interrompe a consulta pelo chat. Nenhum consentimento muda.
- Até 24 registros, incluindo arquivados, sem exclusão automática. Chave de 1 a 36 letras ASCII minúsculas, dígitos, `-` ou `_`, começando por letra ou dígito. Uma linha por campo: decisão / motivo / alternativas / fonte de até 160 / 200 / 120 / 120 caracteres; JSON do rascunho até 1.000 unidades. **Edit → Archive** suspende a consulta; desmarque para retomar. **History → Restore as draft** permite revisar e salvar uma das três versões anteriores. Atualize antes de editar: alterações simultâneas invalidam gravações e exclusões desatualizadas. Sair da aba descarta rascunhos. **Erase** exclui o registro e o histórico em definitivo. Excluir o caderno remove os registros, não os backups ou o histórico do chat.

**1.7.1** · A importação preserva a ordem das notas e aceita exportações completas com caracteres de escape.

**1.7.2 · Vínculos com projetos.** No Pi Roam 1.12, o chat aparece como local de consulta até para cadernos herdados. O Memory agora confere a origem a cada uso. Para a consulta automática e a promoção de notas, o caderno precisa estar no projeto imediatamente acima, nunca em Global. Um vínculo antigo sem a identificação do projeto não permite essas operações. Se quiser refazê-lo, confira quem tem acesso e envie pessoalmente o comando de vínculo. Não há migração automática.

**1.7.7 · Desativar neste local.** Instale uma vez. Nas configurações do chat (inclusive a sessão de um bot) ou projeto, escolha **Memory access → Disable here**. A mudança vale para todos nesse local e nos chats abaixo, sem afetar os demais. Os cadernos ficam ocultos neste local. Ferramentas, captura, consultas, revisão por IA e padrões do Telegram ficam suspensos. Os cadernos compartilhados continuam disponíveis na origem. Notas, decisões, vínculos e consentimentos são preservados. Ao reativar, as opções já autorizadas podem voltar a funcionar. A instalação por si só não ativa a captura. Volte a exibir **Memory access** para restaurar o uso com as mesmas permissões. Não exclua conteúdo nem desinstale o plugin para abrir uma exceção local.

No Pi Roam 1.12.0, **Inherit things** não controla a configuração protegida **Memory access**. Para desativar o plugin, peça a um administrador que use **Disable here**. As permissões e a herança de conteúdo continuam valendo.
