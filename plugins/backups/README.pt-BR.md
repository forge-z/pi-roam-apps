# Pi Backups

[English](README.md) · 0.1.0 · Pi Roam 1.10.0 · Linux, Node 26.15.1 com `deserialize` do `node:sqlite`.

**Complementa o backup nativo, não copia o Pi inteiro.** O `pi.backup` cuida dos bancos do servidor e das sessões. Alguns plugins usam arquivos separados. Instale esta pasta pelos controles de plugins para acessar **This Pi → Pi Backups · Add-on files → Check files**. Só o dono pode conferir presença, tamanho e permissões dos três arquivos principais. A interface não divulga conteúdo, caminhos ou chaves e não exporta dados. Não há ferramentas de agente, agendamento, nuvem nem alteração do backup nativo. O utilitário offline também funciona sem instalar o painel.

## O que entra

- São obrigatórios `forge-scheduler/agenda.sqlite`, `forge-proactive/review.sqlite` e `forge-telegram/bots.json` na pasta do servidor. Inclui os arquivos numéricos de estado do Telegram e `memory-default.json` quando disponíveis. Podem conter tokens, instruções, preferências de acesso e posições de leitura. Trate-os como segredos.
- Ficam de fora bancos nativos do Pi, Vault, variáveis de ambiente, segredos externos, caixas de entrada, anexos, código, outros arquivos e configurações externas. Planeje a recuperação deles e guarde a chave de recuperação do Vault à parte. Referência a um segredo não contém o segredo. Não presuma que o backup nativo esteja ativo ou mantenha versões anteriores.
- Até 32 MiB por banco, 64 KiB por JSON, 64 estados e 96 MiB por arquivo criptografado. Reserve memória para várias cópias. Recusa WAL, arquivos auxiliares SQLite, turno pendente do Telegram, arquivos vinculados e sobrescrita. Use pastas confiáveis sob seu controle, sem outros processos gravando. Não protege contra sistema comprometido ou outro processo da mesma conta.

## Ensaio offline pelo proprietário

Use um desligamento normal ou uma cópia consistente feita com o Pi parado. O comando **não comprova que o Pi está parado**. Nunca apague arquivos auxiliares para forçar uma cópia. Aguarde a conclusão de trabalhos e entregas. Use armazenamento privado, sem terminal compartilhado nem sincronização da pasta temporária. Prepare pastas privadas (0700), com a chave em mídia protegida separada. Na pasta deste plugin, substitua os nomes abaixo por caminhos locais sem links simbólicos. `SERVER` é a pasta do servidor offline, não a raiz de dados do Pi. Arquivos de destino e pasta de extração não podem existir. Nunca cole chaves no chat nem na linha de comando.

```sh
node offline.mjs keygen KEY_FILE
node offline.mjs pack-stopped SERVER KEY_FILE NEW_ARCHIVE
node offline.mjs verify NEW_ARCHIVE KEY_FILE
node offline.mjs extract NEW_ARCHIVE KEY_FILE NEW_STAGE
```

Gere a chave uma vez e guarde uma reserva segura separada. Sem ela não há recuperação. AES-256-GCM usa chave aleatória de 256 bits e nonce aleatório de 96 bits por cópia. A criação compara duas leituras e autentica o arquivo gravado. Verifique antes e depois de transferir. A validação confere autenticidade, caminhos previstos, `quick_check` do SQLite, tabelas e estrutura básica do JSON. Não comprova exatidão dos dados, atualidade ou credenciais completas. Interrupções podem deixar arquivos parciais. Isole-os e use novos destinos. Use apenas cópias confiáveis.

A extração grava dados descriptografados numa nova pasta privada. Nunca restaura por cima da instalação. Ensaie em ambiente isolado, sem saída de rede. Confira a cópia correspondente do Pi, identidades e versões. Antes de migrar manualmente, revise tarefas pendentes, aprovações, acessos revogados, horários, posições de leitura do Telegram, tokens e risco de mensagens duplicadas. Nunca rode dois leitores do mesmo bot. Preserve os originais e descarte com segurança a pasta descriptografada. A restauração nativa é separada, em um Pi novo e supervisionado. Consulte `pi.backup`.
