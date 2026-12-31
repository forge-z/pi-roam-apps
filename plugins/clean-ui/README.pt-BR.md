# Pi Clean UI

Tema web para o Pi Roam 1.12.0, inspirado no [Maui](https://github.com/tanishqkancharla/pi-roam-maui). Os destaques são laranja `#FF8800` no modo claro e roxo `#6F5F96` no escuro. Para facilitar a leitura, os textos pequenos usam laranja mais escuro ou lilás mais claro. O Pi controla o modo de cor e o tamanho do texto. Sem fontes externas, serviços ou contas adicionais.

[English](README.md) · Português · 0.1.0

- **Your preferences → Preferences → Appearance:** mantenha System ou escolha Light ou Dark.
- **Chat & project defaults → Pi Clean UI · appearance:** escolha Clean (padrão) ou Native para todas as conversas, um projeto ou o chat atual. Inherit remove uma exceção. É uma preferência pessoal da página, não uma alteração nos bots. Vale a escolha mais específica no caminho da página aberta. Painéis lado a lado compartilham o tema da página.
- **Settings → Clean UI access → Disable here:** restaura o visual nativo no chat ou projeto, inclusive nos chats abaixo dele. Para desfazer, use **Disabled here → Enable**. A preferência pessoal não reativa um tema desabilitado nesse local.

O tema ajusta a barra lateral, as abas, a conversa e o campo de mensagem. Mantém os controles, anexos, ordem das mensagens e comportamento do teclado. Não lê conversas nem pede acesso a ferramentas. O Pi salva as preferências pessoais e os identificadores dos locais das exceções (até 256). Com cores forçadas ou sem suporte a `light-dark()` no CSS, o visual continua nativo. Evite combinar temas. Atualizações do Pi podem mudar os seletores visuais.

Revise e instale apenas `plugins/clean-ui/` conforme o [guia](SKILL.md). Para voltar ao visual original em todo o Pi, desative o plugin em Settings → Plugins. Os demais plugins e suas preferências continuam intactos.
