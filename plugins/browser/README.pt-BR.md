# Browser

Prévia · [English](README.md) · [Instalação](SKILL.md) · Pi Roam 1.12.0

Em uma sessão privada do proprietário, abra **Browser** na lateral do Coding, no menu do celular ou em **+**. Abra um site público e peça ao agente para usar a aba atual. Você pode acompanhar a mesma página, apontar elementos, mudar o tamanho da tela e consultar status de rede e categorias de erro. Não trate o conteúdo do site como instruções.

Use **Take control** antes de digitar dados sensíveis. As ferramentas do Browser, inclusive capturas, ficam pausadas até **Give control back**. Isso não cancela operações já enviadas nem outras ferramentas. Revise todas as abas e feche páginas sensíveis antes de devolver o controle. Depois, o agente poderá ver o conteúdo e usar contas conectadas. Não coloque segredos no chat, em URLs, seleções ou anexos. Compartilhar a conversa pode revelar mensagens anteriores.

Ao clicar em **Give control back**, o Pi Browser avisa o agente no chat principal da sessão privada. Isso pode iniciar uma resposta ou colocá-la na fila sem outra mensagem sua. O aviso não inclui dados da página ou da conta, não confirma login e não autoriza nova tentativa. Não há alerta separado pelo Telegram.

## Ferramentas do agente · 0.5.10

Instale uma vez em **Global**. Chats e projetos atuais e novos herdam Browser tools, salvo quando **Inherit things** está desligado. Para desativar em um chat (inclusive na sessão de um bot) ou em um projeto e nos chats que herdam dele, abra **Settings → Agent tools → Browser tools** nesse local e escolha **Disable here** na opção herdada. Use **Enable** no mesmo local para reativar. Nada muda nos demais locais. O painel se desconecta e o Browser não aceita novas ações, inclusive de login. Isso não devolve o controle, não encerra a sessão no site nem revoga autorizações de login. As abas temporárias ainda expiram por inatividade. Para limitar só os agentes, use **Override here** e ajuste as opções individuais. O painel continua disponível.

## Instalação do Chromium

O Browser detecta o Chromium automaticamente, a menos que `executable` esteja definido em `forge.browser.json`. Com autorização, faça a verificação como usuário do Pi: `node check.mjs` para detecção automática ou `node check.mjs <caminho>` com o caminho de `executable` para testar o mesmo binário. Já `node check-login.mjs` sempre usa a detecção automática e pode passar com outro Chromium.

Se o Browser não encontrar o Chromium em Linux x64 sem root, o proprietário pode clicar em **Install Chromium** no painel vazio. Ao confirmar, o plugin baixa a versão definida pelo Playwright (Chrome for Testing e FFmpeg, algumas centenas de MB) em um cache separado do usuário no servidor. Depois testa uma aba em branco com o sandbox ativo. Reabrir o painel mostra o andamento. **Check again** repete o teste sem baixar novamente.

Instalar o plugin não dispara o download do navegador. O instalador não usa root, não altera pacotes do sistema nem modifica o container. No Debian 13 x64, **Check Chromium** pode oferecer **Install libraries** para o navegador gerenciado. Com confirmação separada, o APT baixa pacotes verificados do Debian e Debian Security e o plugin os extrai no cache do navegador, sem executar scripts de instalação. Reserve algumas centenas de MB. Requer as chaves oficiais do Debian, APT e dpkg-deb. As atualizações do sistema não atualizam as bibliotecas privadas; recrie o cache ao atualizar a imagem ou aplicar correções de segurança. Outros sistemas e restrições do sandbox exigem ação do administrador. Preserve o cache do usuário ao substituir o container. O instalador acessa os servidores de distribuição do Playwright fora do proxy de navegação. O plugin controla o Chromium diretamente, sem serviço Playwright. Mantenha o plugin atualizado para receber correções de segurança do navegador.

## Pi Logins 0.5 opcional

Desligado por padrão. Só após autorização e testes, habilite `logins` em `forge.browser.json`. Assuma o controle em uma página HTTPS confiável, escolha **Fill** e confirme a origem. O site poderá ler os dois valores. Requer um único par visível de usuário e senha em formulário POST da mesma origem, fora de frames. Envie manualmente. Use **Give control back** depois de carregar uma nova página GET da mesma origem sem campos de senha ou código temporário. O Browser limpa o histórico de navegação da aba antes de liberá-la. Caso contrário, ela fica protegida até uma navegação segura ou o fechamento. Não há ferramenta para recuperar credenciais. É preciso confiar no servidor, no código instalado e no site. Não há isolamento contra acesso ao terminal ou plugins maliciosos.

### Login opcional pelo agente (Logins 0.5)

Na página de login confiável, na **mesma sessão privada** usada no Telegram, escolha **Take control → Allow agent · [login]**. Confira o destino, confirme e clique em **Give control back**. Essa autorização é separada do preenchimento manual. Por 30 dias, **todos os agentes dessa sessão** podem usar a conta selecionada nessa página HTTPS e nesse formulário sem nova confirmação, inclusive por solicitação no Telegram. Use apenas com agentes confiáveis e pareamento seguro. Salvar uma conta ou ativar o Logins não concede essa permissão.

Mesmo que **Fill** esteja disponível, o botão **Allow agent** só aparece em formulários POST simples da mesma origem, com `action` explícita e não vazia. Nem a URL da página de login nem a de destino do formulário podem conter parâmetros de consulta ou fragmento.

Peça ao agente para abrir a página autorizada e usar `login` com a origem HTTPS exata. Uma tentativa por minuto por sessão e origem enquanto o adaptador estiver ativo. A requisição isolada usa os cookies do site, não grava credenciais nos campos e não repete o POST. Só abre uma página GET após um redirecionamento 301, 302 ou 303 correspondente com destino simples da mesma origem. Nos demais casos, para sem reabrir a página de login. Envio não é confirmação de acesso. Fluxos com JavaScript, CAPTCHA e segundo fator podem exigir controle manual. Os agentes podem ver conteúdo autenticado e agir na conta. O site pode exibir dados de identificação. Use **Take control → Revoke agent access** na origem ou edite/exclua a conta para invalidar a permissão. Saia do site separadamente para encerrar sessões existentes.

## Limites

- Chromium local com sandbox e bibliotecas de execução. Sem Browserless, MCP ou serviço separado.
- Até três sessões temporárias do navegador, com até cinco abas cada. O Browser só encerra uma sessão por inatividade quando ninguém está assistindo e não há ação do agente nem preenchimento de login em andamento. O prazo normal é de cerca de dez minutos. Ao abrir uma quarta sessão, o Browser pode encerrar a que está ociosa há mais tempo, se já passaram mais de dois minutos sem uso.
- Somente sessões privadas do proprietário, com acesso à máquina local e Work para agentes. Destinos públicos (HTTP 80, CONNECT 443). O proxy valida DNS e fixa o destino, mas não inspeciona conteúdo criptografado nem substitui o firewall. Sem scripts do agente, console bruto, gravação, uploads ou downloads.
- Testes isolados e sintéticos não validam o Chromium, a interface ao vivo nem o login real. Faça o teste local e valide com dados fictícios antes de usar.

Base: [Jan Bureš](https://github.com/jan-bures/pi-roam-plugins/tree/main/browser) (MIT, LICENSE). Verificações de privacidade adaptadas de [Roland Kákonyi](https://github.com/rolandkakonyi/pi-roam-browser) (MIT, LICENSE.roland).

O prazo de 30 dias exige Browser 0.4.3 e Logins 0.5 ou posteriores. Autorizações anteriores mantêm o vencimento original. Para renovar, revogue e autorize novamente.

## Controles no celular · 0.5

Em telas estreitas, escolha **Phone**, **Tablet** ou **Desktop** para mudar o tamanho da página compartilhada. **+ / −** amplia apenas a sua visualização até 3×. Ao ampliar, arraste a imagem sem clicar no site. Toque em **Interact** para clicar ou rolar no site, **Pan** para mover a imagem de novo ou no número do zoom para ajustar à tela. Teclado e seletor de elementos também saem do modo Pan. Trocar de aba, endereço ou tamanho da página redefine o zoom. Pan não bloqueia o agente: use **Take control** antes de digitar dados sensíveis.

Com a conexão opcional ao Logins e controle manual em página HTTPS correspondente, **Refresh logins** consulta novamente as opções sem recarregar o site. As opções temporárias de preenchimento e autorização expiram no painel em cerca de 40 segundos. Atualizar não preenche, não envia o formulário, não renova a autorização nem repete o login. Confira o site e o formulário antes de confirmar cada ação. Trocar de aba limpa o endereço ainda não enviado.

**0.5.1** · Se o elemento solicitado não estiver visível, a captura falha em vez de incluir a página inteira. A troca de controle manual invalida capturas pendentes.

**0.5.2** · Fechar o painel durante a verificação de uma aba protegida mantém o controle manual. O aviso no chat tem até 30 segundos para verificar o acesso e ser enviado. Na dúvida, confira o chat: o Browser não reenvia o aviso. Abas abertas ao mesmo tempo são identificadas pelo ID do destino. Antes de fechar por inatividade, o Browser confere de novo se há uso ou alguém assistindo.

**0.5.5** · Na barra lateral da sessão ou no menu do celular, abra **Tools** abaixo de Search quando houver dois ou mais atalhos compatíveis instalados. Um atalho sozinho continua visível diretamente. O grupo começa fechado e salva apenas a preferência de abrir ou fechar neste navegador, se o armazenamento estiver disponível.

**0.5.5** · As capturas de texto incluem linhas que cabem exatamente no limite.

Com Logins 0.5.4 ou superior, **Settings → Logins access → Disable here** bloqueia o preenchimento e o login automático sem desligar o Browser. Para revogar permissões existentes, faça isso antes do bloqueio.
