# Pi Backups

[English](README.md) · 0.3.1 · Pi Roam 1.12.0 · Linux, Node 26.15.1 com `deserialize` do `node:sqlite`.

**Complementa o backup nativo, não copia o Pi inteiro.** O `pi.backup` cuida dos bancos do servidor e das sessões. Alguns plugins usam arquivos separados. Instale esta pasta pelos controles de plugins para acessar **This Pi → Pi Backups · Add-on files → Check files**. Só o dono pode consultar o estado dos quatro arquivos. **Present** indica que o arquivo passou nas verificações básicas de tamanho, permissões e arquivos auxiliares do SQLite. Não confirma que há uma cópia. A interface não divulga conteúdo, caminhos ou chaves e não exporta dados. Não há ferramentas de agente, agendamento, nuvem nem alteração do backup nativo. O utilitário offline também funciona sem instalar o painel.

## O que entra

- São obrigatórios `forge-scheduler/agenda.sqlite`, `forge-proactive/review.sqlite` e `forge-telegram/bots.json` na pasta do servidor. Inclui os arquivos numéricos de estado do Telegram e `memory-default.json` quando disponíveis. Podem conter tokens, instruções, preferências de acesso e posições de leitura. Trate-os como segredos.
- **O Pi Skills é opcional.** Se existir, `forge-skills/library.sqlite` entra automaticamente na cópia com toda a biblioteca privada de rascunhos e o histórico de versões. Não inclui skills instaladas. A ausência da biblioteca não impede a cópia. Arquivos inseguros, falhas de validação, diferenças entre leituras e até arquivos auxiliares do SQLite sem o banco correspondente impedem a criação da cópia.
- Ficam de fora bancos nativos do Pi, Vault, variáveis de ambiente, segredos externos, caixas de entrada, anexos, código, outros arquivos e configurações externas. Planeje a recuperação deles e guarde a chave de recuperação do Vault à parte. Referência a um segredo não contém o segredo. Não presuma que o backup nativo esteja ativo ou mantenha versões anteriores.
- Até 32 MiB por banco, 64 KiB por JSON, 64 estados e 96 MiB por arquivo criptografado, incluindo a codificação (os limites individuais podem não caber juntos). Reserve memória para várias cópias. Recusa WAL, arquivos auxiliares SQLite, turno pendente do Telegram, arquivos vinculados e sobrescrita. Use pastas confiáveis sob seu controle, sem outros processos gravando. Não protege contra sistema comprometido ou outro processo da mesma conta.

## Ensaio offline pelo proprietário

Use um desligamento normal ou uma cópia consistente feita com o Pi parado. O comando **não comprova que o Pi está parado**. Nunca apague arquivos auxiliares para forçar uma cópia. Aguarde a conclusão de trabalhos e entregas. Use armazenamento privado, sem terminal compartilhado nem sincronização da pasta temporária. Prepare pastas privadas (0700), com a chave em mídia protegida separada. Na pasta deste plugin, substitua os nomes abaixo por caminhos locais sem links simbólicos. `SERVER` é a pasta do servidor offline, não a raiz de dados do Pi. Mantenha `KEY_FILE` e `NEW_ARCHIVE` fora de `SERVER`: o comando `pack-stopped` rejeita caminhos dentro da pasta de origem. Arquivos de destino e pasta de extração não podem existir. Nunca cole chaves no chat nem na linha de comando.

```sh
node offline.mjs keygen KEY_FILE
node offline.mjs pack-stopped SERVER KEY_FILE NEW_ARCHIVE
node offline.mjs verify NEW_ARCHIVE KEY_FILE
node offline.mjs extract NEW_ARCHIVE KEY_FILE NEW_STAGE
```

**Confira a linha do Skills** após `pack-stopped`, `verify` e `extract`. **NOT included** significa que não há rascunhos para recuperar nessa cópia. Se esperava encontrá-los, confira a origem com o Pi parado antes de confiar na cópia. O utilitário ainda lê cópias anteriores, que não incluem a biblioteca. Para ler cópias com o Skills, use esta versão ou uma mais recente.

Gere a chave uma vez e guarde uma reserva segura separada. Sem ela não há recuperação. AES-256-GCM usa chave aleatória de 256 bits e nonce aleatório de 96 bits por cópia. A criação compara duas leituras e autentica o arquivo gravado. Verifique antes e depois de transferir. A validação confere autenticidade e caminhos previstos. Verifica as tabelas e executa `quick_check` no Scheduler e no Proactive. No Skills, executa `integrity_check` e confere as colunas dos rascunhos e as listas de versões em JSON, que não podem estar vazias. Também verifica a estrutura básica do JSON do Telegram. Não comprova exatidão dos dados, atualidade ou credenciais completas. Interrupções podem deixar arquivos parciais. Isole-os e use novos destinos. Use apenas cópias confiáveis.

A extração grava dados descriptografados apenas numa nova pasta privada (0700, arquivos 0600). Não sobrescreve a instalação nem instala ou executa rascunhos. Ensaie em ambiente isolado, sem saída de rede. Confira a cópia correspondente do Pi, as identidades dos donos e as versões dos plugins. Revise os rascunhos e o histórico em privado: a biblioteca pode trazer de volta conteúdo excluído.

**Mantenha o Scheduler e o Telegram parados durante a recuperação.** Uma agenda antiga pode reativar aprovações revogadas e fazer os cursores de eventos retrocederem. Nunca a copie para um serviço em execução. Antes de migrar manualmente, confira tarefas pendentes, horários, execuções restantes, cursores, posições de leitura do Telegram e validade dos tokens. O dono deve revisar novamente as autorizações antes da retomada para evitar tarefas ou entregas duplicadas. Nunca rode dois leitores do mesmo bot. Preserve os originais e descarte com segurança a pasta descriptografada. A restauração nativa é separada, em um Pi novo e supervisionado. Consulte `pi.backup`.

**0.2.1** · A verificação offline rejeita revisões incompletas do Skills. Arquivos anteriores sem Skills continuam compatíveis.

**0.3.0** · O utilitário offline aceita a lista original do Telegram e o formato opcional `{bots, defaults}` do Telegram 0.26.0. Preserva o arquivo byte a byte, sem consultar credenciais nem aplicar preferências. Use esta versão ou uma mais recente para ler cópias nesse formato. Revise os padrões da conta e as exceções por bot antes de retomar: os padrões também valem para novos bots da mesma pessoa e conta.
