# Pi Images

**0.1.0**

Editor de imagens estáticas para **Pi Roam 1.12.0**. O processamento acontece no seu navegador, mesmo quando o Pi está em outra máquina. Não gera imagens, não chama modelos nem serviços na nuvem e não inclui ferramentas para o agente ou codecs próprios.

## Criar uma cópia

1. Na conversa, abra **Images** (em **Tools**, se estiver agrupado) ou use **Open Images**. Em **Choose image**, escolha um arquivo local PNG, JPEG ou GIF. O painel mostra o formato detectado, as dimensões exibidas e o tamanho do arquivo. Não arraste arquivos privados para a conversa.
2. Arraste sobre a prévia para selecionar uma área, use **Center square** ou informe **Left** (esquerda), **Top** (topo), largura e altura em pixels inteiros. O canto superior esquerdo é (0, 0). **Full image** restaura a imagem inteira. Alterar o recorte redefine as dimensões da cópia.
3. Escolha as dimensões de saída e PNG ou JPEG. **Keep proportions** ajusta largura e altura juntas. PNG permite manter a transparência. JPEG tem perdas: escolha a qualidade e lembre que áreas transparentes ficam brancas.
4. Clique em **Prepare copy**. Confira o resultado e o tamanho do arquivo antes de clicar em **Download**. Qualquer ajuste invalida a cópia preparada. O nome sugerido é `pi-image-copy.png` ou `pi-image-copy.jpg`. Se o navegador pedir para substituir um arquivo, escolha outro nome. Use **Clear** para recomeçar.

**A saída é sempre estática.** Para GIF e PNG animado, o navegador usa um único quadro. Não há exportação em GIF. O Canvas recodifica os pixels, sem copiar o arquivo original. Metadados, perfis de cor e profundidade de bits podem se perder. Entrada: até 16 MiB, 8192 px por lado e 16.777.216 pixels no total. Saída: de 1 a 4096 px por lado. Recortes maiores começam reduzidos para caber. É preciso um navegador moderno com ImageBitmap, Canvas e downloads. Mesmo dentro dos limites, o navegador pode recusar alguns arquivos ou imagens grandes.

## Privacidade e acesso

O servidor só registra **Images access**. O plugin não envia a imagem, não lê anexos nem caminhos da conversa, não publica cópias no chat e não guarda uma galeria. Cada pessoa trabalha no próprio navegador, mesmo em conversas compartilhadas. O editor não grava no original. O navegador e o sistema operacional gerenciam os downloads. Use **Clear** antes de compartilhar a tela. Trocar de conversa, fechar o painel ou sair da visualização pode descartar edições não salvas.

O administrador pode escolher **Settings → Images access → Disable here** na conversa ou no projeto. A exclusão vale para esse local e os níveis abaixo, inclusive conversas futuras. Para reativar, use **Disabled here → Enable** no mesmo local. Quando o acesso termina, o painel e o link de download somem. Uma operação já iniciada no navegador pode terminar. Downloads anteriores não são cancelados nem apagados.

## Instalação e verificação

Siga [SKILL.md](SKILL.md). Instale apenas a pasta deste plugin. Com Node 26 e as dependências da versão indicada do Pi Roam, execute nesta pasta:

```sh
node --test --test-concurrency=1 *.test.mjs
tsc --noEmit
pi-roam plugin check . --json
```

Os testes usam um servidor Pi isolado, cabeçalhos de imagem sintéticos e simulações das APIs do navegador. Não verificam os codecs de cada navegador nem uma instalação em uso. O atalho segue o padrão do Pi Browser (MIT, [LICENSE.jan](LICENSE.jan)).
