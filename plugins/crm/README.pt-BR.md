# Pi CRM

Funil de vendas manual para o proprietário do Pi Roam 1.12.0. Em uma sessão privada do Coding, abra **CRM** (em **Tools** quando houver outros plugins participantes) ou use **Open CRM**. Cada sessão começa vazia e mantém seus próprios registros. A interface é em inglês.

## Como usar

1. Cadastre uma empresa e depois um contato ou uma oportunidade. Cada oportunidade pertence a uma empresa e pode ter um contato dela. Busque por nome, empresa, dados de contato ou próxima ação.
2. Em **Pipeline**, role na horizontal e abra o cartão. Escolha **Lead**, **Qualified**, **Proposal**, **Won** ou **Lost**, inclua uma nota e salve. O histórico guarda os últimos 40 eventos por registro, com edições, mudanças de etapa e notas, não cópias completas. Antes de excluir empresas ou contatos, desvincule os registros dependentes. A exclusão confirmada apaga também o histórico e não pode ser desfeita.
3. Defina a próxima ação e, se quiser, uma data. **Follow-ups** lista as ações abertas por data, com as sem prazo no fim. Limpe a ação ao concluí-la ou antes de fechar a oportunidade. O plugin não envia mensagens, não agenda lembretes nem aciona agentes.
4. Os totais consideram todo o quadro, independentemente da busca. Use uma única moeda e ponto decimal (até duas casas). O valor em aberto soma as oportunidades abertas; campos vazios valem zero. **Won / closed** compara ganhos ao total de ganhos e perdas. O contador de prazos inclui ações abertas com data até hoje no calendário local do navegador. Recarregue ao virar o dia ou após edições em outra aba.

## CSV de contatos

Cole o texto separado por vírgulas em **CSV**, clique em **Review CSV**, confira cada inclusão e confirme. Use este cabeçalho e uma linha por contato. Empresa e nome são obrigatórios. Coloque campos com vírgula entre aspas e duplique aspas internas.

```csv
company,name,email,phone
Sample,Example,person@example.invalid,
```

Limite de 100 contatos e 64 KiB por importação. A comparação das empresas normaliza maiúsculas, Unicode e espaços. Empresas novas são cadastradas. A importação inteira é recusada se houver nomes de contato repetidos na mesma empresa, e-mails iguais ou telefones com os mesmos dígitos. Não há atualização ou mesclagem automática. O nome da oportunidade também deve ser único por empresa.

**Download contacts CSV** baixa todos os contatos com o nome da empresa em texto simples. Não inclui histórico, oportunidades nem empresas sem contatos. Não é backup. Campos que parecem fórmulas recebem um apóstrofo inicial, que pode alterar valores na reimportação (o `+` do telefone é restaurado). Abra como texto, sem executar fórmulas. Proteja ou exclua os arquivos baixados separadamente.

## Acesso e limites

Só o proprietário tem acesso. O servidor verifica o compartilhamento da sessão e do agente a cada solicitação. Não há ferramentas de agente, serviços externos, notificações nem sincronização em segundo plano. A tabela local nativa separa sessão e proprietário, sem criptografia adicional. Os dados já exibidos na aba do proprietário não somem remotamente. Feche o painel antes de mudar o acesso. Arquivar preserva os dados. A remoção da sessão ou pessoa limpa seus registros com o plugin ativo; remoções enquanto estiver desligado podem deixar dados. Desativar não apaga registros.

Limite de 500 registros e 512 KiB por quadro. Gravações e importações conferem a revisão na mesma transação. Em caso de conflito, copie as alterações não salvas, recarregue e confira antes de tentar novamente. Se a conexão cair, recarregue para verificar se a alteração foi salva.

Veja o [guia de instalação e testes isolados](SKILL.md). O atalho e as verificações de acesso adaptam código sob licença MIT: [LICENSE.jan](LICENSE.jan) e [LICENSE.roland](LICENSE.roland).

Pi CRM 0.1.3 · [English](README.md)

**0.1.1 · Padrões pessoais.** Em **Your preferences → Preferences → Chat & project defaults**, abra a opção. Escolha **All chats** ou um projeto ou chat no caminho da página atual. **Inherit** remove só aquela exceção. Escolha a aba inicial. Cada funil continua pertencendo a uma sessão privada. A preferência não transfere contatos.

**0.1.3 · Desativação local.** No chat, na sessão do bot ou no projeto, use **Settings → CRM access → Disable here**. O bloqueio vale só ali e nos níveis abaixo. Para voltar, use **Disabled here → Enable** no mesmo local. Os dados salvos não mudam.
