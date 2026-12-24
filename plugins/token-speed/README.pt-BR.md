# Token Speed

Exibe a média de tokens de saída por segundo ao lado do custo no Pi Roam. O valor muda ao fim de cada requisição ao modelo, não durante a geração. Inclui a espera inicial e os tokens de raciocínio informados, sem somar o tempo de execução das ferramentas. Um traço indica que não há medição válida.

[English](README.md) · [Instalação](SKILL.md) · Pi Roam 1.10.0

Apenas interface web. Sem rede, armazenamento ou novas chamadas ao modelo. Usa o ponto de extensão ComposerFooterView e lê a propriedade model das métricas nativas. Se essa propriedade deixar de existir, mantém o rodapé original. Não combine com outra substituição desse componente.

**0.1.1** · A interface usa os tipos de módulos CSS fornecidos pelo Pi Roam. A contagem de tokens não mudou.
