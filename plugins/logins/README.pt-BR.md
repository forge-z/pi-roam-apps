# Logins

Gerencie logins pela barra lateral do Coding ou pelo menu no celular. Cada proprietário do Pi tem uma lista própria. Sem ferramentas para agentes, chamadas aos sites ou alterações na tela nativa do Vault.

O adaptador opcional do servidor permite preencher dados no [Pi Browser](../browser/README.pt-BR.md) com confirmação do proprietário. A opção vem desligada. O site escolhido pode ler os dois valores. Instale apenas plugins confiáveis.

[English](README.md) · [Instalação](SKILL.md) · Pi Roam 1.12.0

- **New login**: digite nome, URL HTTPS, usuário e senha diretamente no painel, por uma conexão segura. Nunca envie credenciais pelo chat. Nome e URL são metadados pesquisáveis locais, **não criptografados pelo Vault**. Evite caminhos confidenciais. URLs com parâmetros, fragmentos ou credenciais são recusadas.
- **+ Add website**: cadastre até dez endereços HTTPS para o mesmo login. Inclua `www` e outros subdomínios explicitamente. A comparação usa a origem exata (protocolo, domínio e porta), não o caminho. Informe usuário e senha para incluir uma nova origem. Para remover um endereço adicional, não precisa redigitá-los. Editar revoga as autorizações do agente; autorize cada origem separadamente.
- **Edit**: para renomear, deixe usuário e senha em branco. Para trocar as credenciais ou a URL principal, informe ambos. **Delete** exclui após confirmação. Use Refresh para ver mudanças feitas em outra aba. Uma edição antiga não sobrescreve outra mais recente.
- O serviço só admite proprietários, sem rastreamento das chamadas. Usuário e senha são armazenados juntos no cofre nativo, vinculados ao item fixo Logins. O painel não permite revelar os valores gravados. Mantenha uma cópia de recuperação. O administrador do servidor e os plugins instalados precisam ser confiáveis.
- Verifique a persistência dos dados e da chave separada do cofre ao recriar o container. Siga a orientação de recuperação do Vault: o backup sozinho não inclui a chave. Remover o plugin não apaga os dados. Para descartá-los, exclua os registros primeiro.

## Acesso delegado opcional

Com o Pi Browser 0.4.3, o proprietário pode autorizar separadamente uma conta por origem HTTPS e sessão privada por 30 dias. Todos os agentes dessa sessão podem entrar sem nova confirmação, inclusive pelo Telegram. A página, o destino e os nomes dos campos ficam como metadados no servidor, sem a senha. O site recebe as credenciais; o agente recebe um aviso de envio, não as credenciais. Agentes podem ver e usar a conta conectada. Use **Take control → Revoke agent access** no Browser ou edite/exclua o login salvo para impedir novos envios. Saia do site para encerrar sessões ativas.

O prazo de 30 dias exige Browser 0.4.3 e Logins 0.5 ou posteriores. Autorizações anteriores mantêm o vencimento original. Para renovar, revogue e autorize novamente.

**0.5.1** · O preenchimento manual confere novamente a revisão e o site após ler o segredo. Se o login mudou, atualize as opções e confira o site antes de confirmar.

**0.5.3** · Ao atualizar a lista ou alterar um login, o Pi tenta novamente limpar credenciais. O servidor registra referências opacas, não o conteúdo dos segredos. A alteração no índice pode ocorrer antes da remoção no cofre. Após uma interrupção, confira o estado atual antes de repetir a operação. A limpeza preserva referências em uso e não recupera órfãos sem registro, inclusive se houver uma queda entre a criação no cofre e o registro.

**0.5.6 · Desativação local.** No chat, na sessão do bot ou no projeto, use **Settings → Logins access → Disable here**. O bloqueio vale só ali e nos níveis abaixo. Para voltar, use **Disabled here → Enable** no mesmo local. Use Browser 0.5.6 ou superior para o preenchimento manual por sessão. O bloqueio vale para preenchimento e login automático, não para o cofre global do dono. As autorizações existentes mantêm a validade e podem voltar a funcionar ao reativar. Revogue-as separadamente. O bloqueio não encerra sessões em sites.
