# Login opcional no celular · Turnstile 0.1.3

[English](README.md) · [Guia de instalação](SKILL.md)

O [Turnstile de Rui Carmo](https://github.com/rcarmo/pi-roam-plugins/tree/930834bce721ac713ee79bb7e05fb077142276cf/plugins/turnstile) é experimental. Permite entrar no Pi Roam 1.12.0 dentro do app da Tela de Início, sem depender da sessão do Safari. Não copia o login nem recupera dados apagados do aparelho.

## Antes de usar

1. Siga os [comandos de preparação e teste](README.md#reproduce-in-isolation) com Node 26.15.1, Git, SDK 1.12.0 e cache npm previamente autorizado. Use um clone de confiança e uma pasta nova fora do Pi. O preparo confere a revisão e a pasta de origem, mantém a licença MIT e o identificador original. A lista de dependências fixa 35 pacotes com seus hashes, sem scripts de instalação. O SDK é fornecido pelo ambiente. A verificação pode avisar sobre a ausência do SDK nas dependências de desenvolvimento.
2. O teste de rotas usa um servidor descartável com endereço simulado. Não valida o certificado, uma chave de acesso nem o iPhone físico. Leia os arquivos `SECURITY.md` e `README.md` da pasta preparada, mas ignore o comando de instalação do catálogo completo. Garanta backup dos dados e do cofre e uma forma independente de recuperar o acesso pelo terminal.
3. Só com aprovação, instale **apenas a pasta preparada**. A integração não instala o catálogo, não cria login e fica desligada por padrão. A ativação de `rcarmo.turnstile` em **Plugins** exige autorização separada. Não instale duas cópias.

## No iPhone

Use o domínio HTTPS direto cadastrado, com a mesma porta e certificado confiável. Não use Radius nem IP para passkeys. Mantenha a sessão nativa aberta. O próprio titular deve usar um login nativo de proprietário com menos de cinco minutos para cadastrar a chave em **Your preferences → Turnstile → Add passkey**. Código de autenticador é outra opção. Não envie chaves, links de entrada ou códigos a agentes.

Adicione o endereço normal do Pi à Tela de Início com **Abrir como App da Web** ligado. Pelo ícone, toque em **Sign in with Turnstile → Use a passkey**. Confira a conta, feche o app e reabra pelo mesmo ícone. Se pedir autenticação a cada abertura, confira primeiro se o iOS conserva os dados do site e se o domínio continua idêntico.

Para retirar, faça um novo login nativo de proprietário, escolha **Pause and end local sign-ins**, confirme o encerramento das sessões e só então desative o plugin. Desativar sozinho não revoga acessos. Não apague o cofre nem reverta dados migrados.
