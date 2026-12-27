[English](README.md) · Português

# Pi Roam Apps

Plugins independentes para o [Pi Roam](https://pi.dev). Instale só a pasta do plugin desejado, não o catálogo inteiro.

| Plugin | Função | Versão | Testado com | Instalar com agente |
| --- | --- | --- | --- | --- |
| [Pi Ask](plugins/ask/README.pt-BR.md) | Escolhas de esclarecimento na conversa principal privada e no Pi Telegram opcional. | 0.1.0 | Pi Roam 1.12.0 (isolado) | [Instalação](plugins/ask/SKILL.md) |
| [Pi Backups](plugins/backups/README.pt-BR.md) | Verificação pelo dono e cópias criptografadas offline de Scheduler, Proactive, Telegram e, se houver, dos rascunhos do Pi Skills. | 0.2.1 | Pi Roam 1.12.0 (isolado) | [Guia de instalação](plugins/backups/SKILL.md) |
| [Pi Browser](plugins/browser/README.pt-BR.md) | Aba ao vivo com controle manual em sessões privadas. Instalador opcional do Chromium. | 0.5.5 | Pi Roam 1.12.0 (isolado) | [Guia de instalação](plugins/browser/SKILL.md) |
| [Pi Stats](plugins/stats/README.pt-BR.md) | Estatísticas privadas da conversa principal: tokens, custos dos modelos, latência e erros, com filtros de 30 e 90 dias e limite de 10.000 registros. | 0.2.0 | Pi Roam 1.12.0 (isolado) | [Guia de instalação](plugins/stats/SKILL.md) |
| [Pi Logins](plugins/logins/README.pt-BR.md) | Logins de sites no cofre nativo, exclusivos do proprietário. | 0.5.3 | Pi Roam 1.12.0 | [Guia de instalação](plugins/logins/SKILL.md) |
| [Pi Health](plugins/health/README.pt-BR.md) | Erros de ferramentas em sessão privada, com monitoramento local contínuo opcional, exclusivo do proprietário. | 0.2.0 | Pi Roam 1.12.0 (isolado) | [Guia de instalação](plugins/health/SKILL.md) |
| [Token Speed](plugins/token-speed/README.pt-BR.md) | Tokens de saída por segundo da última requisição ao lado do custo. | 0.1.2 | Pi Roam 1.12.0 | [Guia de instalação](plugins/token-speed/SKILL.md) |
| [Pi Memory](plugins/memory/README.pt-BR.md) | Decisões privadas, notas, revisão guiada opcional Dream, retomada de conversas, memória de projeto, busca BM25 local e histórico de revisões. | 1.7.1 | Pi Roam 1.12.0 | [Guia de instalação](plugins/memory/SKILL.md) |
| [Pi Telegram](plugins/telegram/README.pt-BR.md) | Conversa privada no Telegram com retorno opcional após a conclusão de um subagente, sem espelhar o chat web. | 0.25.2 | Pi Roam 1.12.0 (isolado) | [Guia de instalação](plugins/telegram/SKILL.md) |
| [Pi Usage](plugins/usage/README.pt-BR.md) | Consumo das assinaturas no painel de custos e no Status privado do Telegram via CLIs oficiais opcionais. | 0.1.3 | Pi Roam 1.12.0 | [Guia de instalação](plugins/usage/SKILL.md) |
| [Pi Scheduler](plugins/scheduler/README.pt-BR.md) | Lembretes, tarefas de IA aprovadas e verificação opcional de entregas. Adaptador do Bot Inbox apenas para testes locais. | 0.8.2 | Pi Roam 1.12.0 (isolado) | [Guia de instalação](plugins/scheduler/SKILL.md) |
| [Pi Tasks](plugins/tasks/README.pt-BR.md) | Checklist por sessão com progresso ao vivo e retomada da etapa pendente. | 0.1.4 | Pi Roam 1.12.0 (isolado) | [Guia de instalação](plugins/tasks/SKILL.md) |
| [Pi Fallback](plugins/fallback/README.pt-BR.md) | Troca automática opcional após limites de uso explícitos na conversa privada e recuperação manual da resposta. | 0.2.1 | Pi Roam 1.12.0 (isolado) | [Guia de instalação](plugins/fallback/SKILL.md) |
| [Pi Goals](plugins/goals/README.pt-BR.md) | Execução limitada de listas. Revisões privadas, evidências e prazos sobrevivem ao reinício; a autorização não. | 0.4.0 | Pi Roam 1.12.0 (isolado) | [Guia de instalação](plugins/goals/SKILL.md) |
| [Pi Proactive](plugins/proactive/README.pt-BR.md) | Pendências privadas, padrões universais por opção, exceções por bot e alertas opcionais só com a contagem. | 0.6.0 | Pi Roam 1.12.0 (isolado) | [Guia de instalação](plugins/proactive/SKILL.md) |
| [Pi Voice](plugins/voice/README.pt-BR.md) | Microfone ao lado de Send, chamadas com o agente principal, teste local e reprodução Live opcional. | 0.4.0 | Pi Roam 1.12.0 (isolado) | [Guia de instalação](plugins/voice/SKILL.md) |
| [Pi CRM](plugins/crm/README.pt-BR.md) | Funil privado por sessão, empresas, contatos e próximos passos manuais. | 0.1.0 | Pi Roam 1.12.0 (isolado) | [Guia de instalação](plugins/crm/SKILL.md) |
| [Pi Office](plugins/office/README.pt-BR.md) | Painel Office para pessoas e agentes, com prévias visuais, controle manual e cópias validadas. Linux x64. | 0.4.5 | Pi Roam 1.12.0 (isolado) | [Guia de instalação](plugins/office/SKILL.md) |
| [Pi Skills](plugins/skills/README.pt-BR.md) | Rascunhos privados de skills, testes de gatilhos, histórico e exportação em texto para revisão. Não instala rascunhos. | 0.1.0 | Pi Roam 1.12.0 (isolado) | [Guia de instalação](plugins/skills/SKILL.md) |
| [Pi Exa](plugins/exa/README.pt-BR.md) | Busca, extração, Agent, Websets e monitores com eventos assinados. | 0.3.6 | Pi Roam 1.12.0 | [Guia de instalação](plugins/exa/SKILL.md) |

Revise o código em uma versão de confiança e envie o `SKILL.md` dessa mesma versão ao agente. Cada plugin tem seu próprio manifesto, testes e controle de escopo. O guia não é necessário para o funcionamento do plugin.

Este repositório contém código, não suas notas, credenciais ou dados do Pi. Os plugins rodam no seu Pi. Este é um projeto da comunidade, não uma distribuição oficial.
