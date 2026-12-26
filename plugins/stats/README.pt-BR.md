# Pi Stats

[English](README.md) · [Instalação](SKILL.md) · 0.1.0 · Pi Roam 1.12.0

Em uma sessão exclusiva do proprietário, abra **Stats** na barra lateral ou no menu do celular (em **Tools** quando agrupado). Também há o comando **Open Stats**. Escolha um período ou use **Read stats** para consultar as últimas 24 horas. **Refresh** substitui o resultado. Não há coleta em segundo plano.

## O que entra na conta

- O worker lê uma página com até **250 registros mais recentes** da conversa principal da sessão via `SessionHarness` e `conversation.entries` do Durable. O filtro de período se aplica a essa página. Se houver registros anteriores, o painel avisa que a cobertura é parcial. As janelas móveis de 1 hora, 24 horas e 7 dias usam o início da requisição, a criação do resultado da ferramenta ou a data da entrada. **All sampled** remove o limite inferior. Datas ausentes, inválidas ou futuras ficam de fora.
- Cada `AssistantEntry` gravada conta como uma requisição, não como um turno ou cada tentativa HTTP. Só `error` conta como erro do modelo. Interrupções, limites de tamanho e respostas adiadas aparecem à parte. Para ferramentas, entram os resultados de primeiro nível (`ToolResultEntry` e `isError`), não chamadas internas ou sem resultado. Entradas de plugins são mensagens atribuídas a plugins, não confirmações de execução. Não entram subagentes, agendamentos em conversas separadas nem outras sessões.
- A latência usa os valores disponíveis de `durationMs`, inclusive de falhas: tempo da resposta completa ou da ferramenta, não até o primeiro token nem do turno inteiro. Com amostra par, a mediana é a média dos dois valores centrais. O p90 usa a posição de 90% arredondada para cima. As barras comparam as contagens com a maior do grupo.
- Cada contador de tokens do modelo tem cobertura própria. O total informado não é recalculado. Raciocínio e imagens fazem parte da saída; gravações de 1h fazem parte das gravações de cache. Zero pode ser o padrão do provedor. O consumo das ferramentas fica de fora. **—** indica ausência de dados válidos.
- Em dólares, `usage.cost.total` com `totalFromProvider: true` é informado pelo provedor. Nos demais casos, só valores positivos entram como estimativa de catálogo. Zero estimado pode indicar preço desconhecido. Não use a soma como fatura nem como consumo da assinatura.

## Acesso e retenção

Somente o proprietário. O servidor verifica a permissão de leitura e o compartilhamento da sessão e do agente antes e depois de cada consulta. O worker atende apenas ao servidor, confere a conversa principal e devolve agregados, inclusive nomes de provedores, modelos e ferramentas. A leitura dos registros é temporária no worker. O Stats não copia mensagens, argumentos, resultados nem textos de erro para o relatório. Não grava histórico, não lista sessões, não chama modelos nem acessa serviços externos. A consulta pode ativar o worker da sessão. Um resultado já exibido ao proprietário não é revogado em tempo real; feche o painel antes de compartilhar. O grupo Tools pode guardar localmente se está aberto. Barra lateral e verificações de acesso adaptadas do Pi Browser (avisos MIT incluídos).
