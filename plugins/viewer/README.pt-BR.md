# Pi Viewer

[English](README.md) · [Instalação e verificação](SKILL.md) · 0.1.0 · Pi Roam 1.12.0

Veja uma malha 3D no computador ou no celular sem anexá-la à conversa. Em uma sessão de Coding, abra **Viewer** (dentro de **Tools** se houver outros atalhos) ou use **Open Viewer**. Experimente os controles com o anel de exemplo.

1. Em **Choose model**, escolha um arquivo de confiança neste dispositivo. É um seletor local, **não** o botão de anexos do Pi. Não arraste arquivos privados para a conversa.
2. Arraste para girar. Aproxime ou afaste dois dedos ou use a roda do mouse para ajustar o zoom. Também dá para usar as setas e **− / +** na tela ou no teclado, com a área do modelo em foco. **Front**, **Right** e **Top** enquadram as vistas de frente, da direita e de cima, com Z para cima. **Reset** ou a tecla **Home** volta ao ângulo inicial.
3. Veja a quantidade de triângulos e as dimensões aproximadas em X, Y e Z nas unidades do arquivo. Confira medidas, tolerâncias e integridade no CAD. **Clear** retira o modelo do painel e volta ao exemplo. Se a abertura de outro arquivo falhar, o painel também volta ao exemplo.

## O que abre

- **STL**: binário little-endian com tamanho exato (inclusive com cabeçalho iniciado por `solid`) ou ASCII com linhas padrão de faceta, laço e vértice.
- **OBJ**: posições `v` e faces `f` com índices positivos ou relativos a vértices anteriores. As referências opcionais `vt` e `vn` são conferidas, mas não renderizadas. Grupos, materiais e texturas são ignorados. Não abre curvas, pontos, linhas, scripts nem recursos externos.
- **STEP bem restrito** (`.stp`, `.step`): um único `FACETED_BREP` da Parte 21 → `CLOSED_SHELL` → `FACE`, cada face com um `FACE_OUTER_BOUND` ou `FACE_BOUND` → `POLY_LOOP` de pontos `CARTESIAN_POINT` 3D. Mostra apenas essas facetas nas coordenadas originais. Não há suporte geral a STEP, B-reps avançados, furos no interior de uma face, montagens, posicionamento, conversão de unidades, IGES, glTF, HTML ou SVG. Para os demais arquivos, exporte uma malha triangulada em STL ou OBJ no seu CAD.

Use triângulos ou faces planas estritamente convexas com 3 a 32 vértices. Triângulos de área zero são ignorados e contabilizados. O Viewer não valida sólidos fechados, topologia, unidades nem as demais entidades STEP. A prévia ortográfica usa sombreamento por face e um mapa de profundidade no Canvas 2D. Detalhes finos podem sumir e uma chapa vista de perfil pode ficar invisível. Gire a peça para conferir.

Limites: 12 MiB, 150 mil triângulos, 300 mil vértices OBJ, textos em UTF-8. Até 4.096 caracteres por linha em STL e OBJ. STEP: até 100 mil entidades e 32 mil faces. Modelos muito densos podem ficar lentos, aparecer com resolução menor ou ser recusados. Se necessário, simplifique a malha ou reduza o zoom.

## Acesso e privacidade

Só a disponibilidade é compartilhada pelo Pi. A leitura ocorre na aba do navegador, sem acessar os arquivos da sessão. O plugin não envia nem salva modelos, não exibe nomes de arquivos, não consulta serviços externos, não dá acesso aos agentes e não altera arquivos CAD. Outras pessoas na conversa não recebem a seleção. A peça fica visível na tela: use **Clear** antes de compartilhar a tela. Fechar ou recarregar o painel pode desfazer a seleção.

Instale uma vez em **Global**. Conversas atuais e futuras herdam o recurso pelos projetos, salvo se a herança estiver desativada ou houver uma exceção. Na conversa ou no projeto, use **Settings → Viewer access → Disable here**. Painel, atalho e comando deixam de funcionar ali e nas conversas que herdam essa configuração, sem afetar outros locais. Para restaurar, use **Disabled here → Enable**. Nenhum arquivo é apagado; selecione-o de novo para rever a peça.

O atalho segue o padrão do Pi Browser ([LICENSE.jan](LICENSE.jan), [LICENSE.roland](LICENSE.roland)).
