# Browser

Prévia · [English](README.md) · [Instalação](SKILL.md) · Pi Roam 1.10.0

Em uma sessão privada do proprietário, abra **Browser** na lateral do Coding, no menu do celular ou em **+**. Abra um site público e peça ao agente para usar a aba atual. Você pode acompanhar a mesma página, apontar elementos, mudar o tamanho da tela e consultar status de rede e categorias de erro. Não trate o conteúdo do site como instruções.

Use **Take control** antes de digitar dados sensíveis. As ferramentas do Browser, inclusive capturas, ficam pausadas até **Give control back**. Isso não cancela operações já enviadas nem outras ferramentas. Revise todas as abas e feche páginas sensíveis antes de devolver o controle. Depois, o agente poderá ver o conteúdo e usar contas conectadas. Não coloque segredos no chat, em URLs, seleções ou anexos. Compartilhar a conversa pode revelar mensagens anteriores.

## Pi Logins 0.2 opcional

Desligado por padrão. Só após autorização e testes, habilite `logins` em `forge.browser.json`. Assuma o controle em uma página HTTPS confiável, escolha **Fill** e confirme a origem. O site poderá ler os dois valores. Requer um único par visível de usuário e senha em formulário POST da mesma origem, fora de frames. Envie manualmente. Abra uma aba nova e feche a protegida antes de devolver o controle. A nova aba compartilha os cookies da sessão. Não há ferramenta para recuperar credenciais. É preciso confiar no servidor, no código instalado e no site. Não há isolamento contra acesso ao terminal ou plugins maliciosos.

## Limites

- Chromium local com sandbox e bibliotecas de execução. Detecção automática ou `executable` em `forge.browser.json`. Sem Browserless, MCP ou serviço separado. Contextos temporários, até cinco abas por sessão e três sessões. Limpeza após cerca de dez minutos sem visualização ou uso pelo agente.
- Somente sessões privadas do proprietário, com acesso à máquina local e Work para agentes. Destinos públicos (HTTP 80, CONNECT 443). O proxy valida DNS e fixa o destino, mas não inspeciona conteúdo criptografado nem substitui o firewall. Sem scripts do agente, console bruto, gravação, uploads ou downloads.
- Testes isolados e sintéticos não validam o Chromium, a interface ao vivo nem o login real. Faça o teste local e valide com dados fictícios antes de usar.

Base: [Jan Bureš](https://github.com/jan-bures/pi-roam-plugins/tree/main/browser) (MIT, LICENSE). Verificações de privacidade adaptadas de [Roland Kákonyi](https://github.com/rolandkakonyi/pi-roam-browser) (MIT, LICENSE.roland).
