[English](README.md) · Português

# Pi Memory

Crie um caderno nesta conversa ou compartilhe um caderno entre as sessões de um workspace. As notas ficam em uma tabela do plugin no Pi Roam, separadas do histórico. A captura automática é opcional e vem desligada. Não há chamadas a modelos em segundo plano ou serviço externo obrigatório.

[Instalar e verificar](SKILL.md) · Plugin `forge.memory` · Pi Roam 1.10.0

> Crie um caderno nesta sessão. Lembre que o projeto usa português brasileiro. Mostre a nota e a origem.

Para compartilhar memórias de um projeto, crie o caderno no workspace do projeto e use o mesmo caderno nas outras sessões autorizadas. O caminho da pasta não define o escopo. Não há fusão automática entre cadernos.

Use `make` para criar, `remember` para salvar ou corrigir, `recall` para buscar e `forget` para excluir. A interface mostra as notas; o agente faz as alterações. Cada caderno comporta 100 notas de até 500 caracteres. Em caso de conflito de revisão, releia antes de corrigir. [Referência das ferramentas](README.md#agent-tools).

Todos os leitores do caderno veem todas as notas. Editores podem alterá-las. Uma sessão compartilhada não é privada por pessoa. Não salve segredos: o filtro é parcial. A origem é declarada e não verificada. Apagar uma nota não apaga conversas nem backups.

## Preferências automáticas (0.2.0)

Ative apenas com consentimento em um caderno local de uma sessão privada. A nota de controle `memory.auto` contém `on:<id da pessoa>` e ocupa uma vaga. Leitores veem a configuração e editores podem alterá-la. Apague a nota para pausar captura e recuperação sem perder os fatos anteriores. Cadernos herdados de projetos não participam desse modo.

Só novas mensagens diretas simples da pessoa configurada são analisadas. O vocabulário é limitado: por exemplo, “Prefiro respostas curtas e diretas.” ou “Meu editor é Neovim”. Uma nova preferência reconhecida corrige a anterior da mesma categoria. Até quatro trechos relevantes de 220 caracteres podem ser enviados ao modelo, inclusive de notas manuais. Não há leitura retroativa nem resumo externo.

Correções como “Corrigindo: agora uso Neovim como meu editor.” atualizam a mesma categoria. O reconhecimento de assunto recupera, por exemplo, `os: Linux` para “Qual meu sistema operacional?”. São regras locais, não uma revisão por IA.
