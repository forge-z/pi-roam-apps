# Pi GitHub Tracker

[English](README.md) · [Instalação e verificação](SKILL.md) · 0.1.0 · Pi Roam 1.12.0

Em uma conversa exclusiva do proprietário, abra **+ → GitHub Tracker** ou escolha **Open GitHub Tracker** no menu de comandos. Não é preciso instalar outro plugin do catálogo, ter conta no GitHub nem fornecer token.

1. Digite o nome de um repositório **público** no formato `proprietário/repositório`. Não cole URLs, nomes privados nem credenciais. **Add to chat** salva o nome em minúsculas, sem consultar o GitHub. Cabem oito nomes por conversa.
2. Clique em **Refresh** ao lado de um nome para fazer uma única consulta. O servidor do Pi envia esse nome a `api.github.com`, mesmo se o repositório não for público. Não há consultas automáticas nem alterações no GitHub. Cada clique usa uma requisição REST anônima. Servidores com o mesmo IP podem dividir o limite do GitHub.
3. Confira a hora da consulta em **Checked**. A lista reúne até 20 pull requests e issues **abertas**, em ordem de atualização mais recente. Um aviso indica se há mais itens. A contagem vale só para os itens exibidos. Se um dos tipos ocupar toda a lista, o outro pode não aparecer. Só os números dos itens abrem links para `github.com`. Abrir um link é uma ação separada e usa a sessão normal do GitHub no navegador.
4. Use **Remove** para retirar um nome ou **Clear list** e confirme para limpar esta conversa. Reabra o painel para ver alterações feitas em outra aba. Ao fechar o painel, os resultados são descartados.

## Limites e privacidade

- Uma consulta por vez no Pi. O endereço fixo de issues do GitHub também retorna PRs. O painel pede um item extra para identificar listas parciais. Não segue páginas nem redirecionamentos e não repete a tentativa. O tempo limite é de 10 segundos. Respostas acima de 1 MiB, dados inválidos e erros não são tratados como listas vazias. Se o repositório mudar de nome, informe o novo nome.
- O servidor repassa apenas número, tipo, indicação de rascunho, data de atualização e título em texto simples (até 140 caracteres). Os títulos públicos vêm de terceiros e podem conter dados pessoais. O painel não exibe Markdown, descrição, comentários, autor, avatar, página incorporada ou links recebidos da API. Não armazena resultados, credenciais nem dados da conta do GitHub. Não lê conversas nem configurações locais do Git e não usa agentes, Executor ou a CLI do GitHub.
- Os nomes ficam no servidor local do Pi, separados por proprietário e conversa. Arquivar não apaga a lista. A exclusão permanente da conversa remove a lista se o plugin estiver em execução. Para apagar antes de desinstalar, limpe a lista. Desativar ou compartilhar não apaga os nomes. Só o proprietário pode ter acesso à conversa e ao agente.
- Na conversa ou no projeto, **Settings → GitHub Tracker access → Disable here** bloqueia novas consultas no local e abaixo dele, inclusive em conversas futuras. Restaure no mesmo local em **Disabled here → Enable**. Nenhuma dessas ações altera o compartilhamento ou inicia consultas. Uma requisição já enviada não pode ser desfeita. Se o acesso for revogado, o resultado será descartado.
