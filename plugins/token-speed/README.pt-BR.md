# Token Speed

Exibe a média de tokens de saída por segundo ao lado do custo no Pi Roam. O valor muda ao fim de cada requisição ao modelo, não durante a geração. Inclui a espera inicial e os tokens de raciocínio informados, sem somar o tempo de execução das ferramentas. Um traço indica que não há medição válida.

[English](README.md) · [Instalação](SKILL.md) · Pi Roam 1.12.0

Exibição só na web. O servidor registra a preferência pessoal. Nenhuma medição é armazenada e não há chamadas adicionais ao modelo. Usa o ponto de extensão ComposerFooterView e lê a propriedade model das métricas nativas. Se essa propriedade deixar de existir, mantém o rodapé original. Não combine com outra substituição desse componente.

**0.1.2** · A interface usa os tipos de módulos CSS fornecidos pelo Pi Roam. A contagem de tokens não mudou.

**0.1.3 · Padrões pessoais.** Em **Your preferences → Preferences → Chat & project defaults**, abra a opção. Escolha **All chats** ou um projeto ou chat no caminho da página atual. **Inherit** remove só aquela exceção. Mostre ou oculte os tokens por segundo ao lado do custo. Ocultar o indicador mantém o rodapé nativo. A preferência não guarda dados das requisições.

**0.1.5 · Disable here.** Em um projeto ou chat, use **Settings → Token Speed access → Disable here**. Para voltar, use **Disabled here → Enable** no mesmo local. O rodapé nativo continua, sem calcular a velocidade.
