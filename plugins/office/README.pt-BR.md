# Pi Office

[English](README.md) · [Instalar e verificar](SKILL.md) · 0.2.0 · Pi Roam 1.10.0, Linux x64

Anexe um arquivo confiável e peça: **Mostre as abas. Altere Inputs!A1 para 10 em uma cópia.** Também é possível criar um documento. Abra a cópia pelo caminho devolvido. Sem serviço permanente, MCP ou conversão na nuvem. O motor roda em This device. Prévias e resultados podem ir para o histórico e para o modelo configurado. Prefira sessões privadas. Texto do documento não é instrução.

## Escopo

`forge__office__tools__document` só trabalha com arquivos diretamente na pasta de uploads da sessão na máquina atual. Informe `file` com o nome exato, incluindo o prefixo do upload. `format`: `xlsx`, `docx` ou `pptx`. Somente o dono e o worker autorizado da sessão privada em This device podem usar o painel. Diferentemente da versão 0.1, não aceita uploads remotos nem sessões compartilhadas.

- `status` testa o motor (informe qualquer formato aceito). `inspect` valida e mostra `view: "outline"` ou `"text"` até 12 mil caracteres. Saídas muito grandes podem exceder o limite do processo.
- `create` ou `edit`: 1 a 30 itens em `changes`, cada um com `value` literal em uma linha de 1 a 500 caracteres, sem espaços nas pontas. Não informe `file` ao criar. A saída recebe nome aleatório. O motor trabalha em cópia temporária, nunca no original.
- XLSX: `target: "/Inputs/A1"` (novo: `/Sheet1/A1`). Decimais simples com até 15 dígitos ou texto; não insere fórmulas. DOCX: cria um parágrafo por valor ou altera um trecho como `/body/p[1]/r[1]`. PPTX: cria um slide com título por valor ou altera uma forma como `/slide[1]/shape[1]`. Omita o destino ao criar parágrafos e slides.

## Limites

Apenas documentos comuns de origem confiável. Até 8 MiB compactados, 32 MiB expandidos e 1.500 entradas. A análise conservadora de ZIP e XML UTF-8 verifica tamanhos, CRC e componentes de risco conhecidos. Pode rejeitar arquivos válidos, inclusive com links. Não suporta macros, criptografia, relações externas, objetos incorporados nem assinaturas. Não é antivírus. O motor pode adicionar metadados próprios. Bloqueia a entrega se a validação de entrada ou saída falhar, o lote falhar, faltarem componentes ou mudarem as fórmulas ou mesclagens detectadas. A comparação é heurística. Falhas de gravação podem deixar um novo arquivo parcial. Só use a cópia após confirmação de sucesso.

**A validação estrutural não garante aparência nem totais.** O cache de fórmulas pode desaparecer. Recalcule no Excel mesmo se não houver aviso de cache ausente. Confira números, datas, formatação e layout no Office, especialmente textos mistos e formas. Os testes sintéticos não substituem essa conferência.

[OfficeCLI 1.0.166](https://github.com/iOfficeAI/OfficeCLI/releases/tag/v1.0.166) ([Apache-2.0](https://github.com/iOfficeAI/OfficeCLI/blob/v1.0.166/LICENSE)) é baixado separadamente pelo instalador do operador. A ferramenta confere SHA-256 em cada operação. Exige Linux x64 com glibc, pasta temporária executável, Landlock, seccomp e util-linux compatível com `engine.ts`. Sem alternativa irrestrita. Ambiente reduzido, globalização invariável, gravação restrita, rede bloqueada e limites de CPU e saída. Atualização e processo residente desativados. Remove cópias temporárias ao terminar, sem garantia após uma queda. Use somente em máquina confiável.

## Painel compartilhado (0.2)

Abra **Office** na barra da sessão ou use **Open Office**. O dono precisa de Use na máquina; os agentes, de Work e da ferramenta Office. O painel acompanha as consultas e cópias do agente com atualização a cada cinco segundos quando visível. **Take control** pausa as operações da ferramenta Office. Envie um arquivo confiável, escolha um anexo ou crie uma planilha, parágrafo ou slide com título. O upload adiciona uma cópia à sessão, visível aos agentes com acesso aos arquivos. **Read field** carrega uma célula, trecho de parágrafo ou forma de slide pela posição. **Save a copy** seleciona a nova cópia. **Download** baixa essa versão. A prévia é textual, não reproduz o layout do Office nem é um editor completo de planilhas. Fórmulas não são editáveis. Lista até 200 arquivos mais o ativo.

**Give control back** devolve o controle sem enviar mensagem, acionar IA ou conceder permissões. Peça ao agente que consulte `status` para saber qual arquivo está ativo. Rascunhos não são compartilhados e podem ser perdidos ao navegar, recarregar ou alterar em outra aba. A seleção e o controle ficam na memória da sessão privada até uma mudança ou recarga do plugin ou servidor. Fechar o painel não devolve o controle. Os arquivos continuam disponíveis após reiniciar. A pausa só vale no Pi Office, não em outras ferramentas ou acessos aos arquivos. Use apenas em sessões privadas confiáveis.

Atalho e verificações de privacidade seguem padrões do Pi Browser (MIT: LICENSE.jan e LICENSE.roland).
