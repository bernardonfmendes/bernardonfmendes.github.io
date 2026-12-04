# Demos de sites para restaurantes

Cada pasta é uma proposta (um `index.html`), publicada no GitHub Pages em
`https://bernardonfmendes.github.io/<pasta>/`.

Depois de criar ou alterar uma proposta, antes de publicar, corre:

    python3 ferramentas/otimizar.py <pasta>

O script tira as imagens e fontes de dentro do HTML para ficheiros (`img/`, `fonts/`),
põe as imagens fora do primeiro ecrã a carregar só quando são precisas, e cria a
pré-visualização para o WhatsApp/Instagram (`og.jpg` + meta tags `og:`). Pode correr-se
várias vezes. Se mudares o topo da página, apaga o `og.jpg` dessa pasta para ser refeito.

## Logótipo do restaurante

Pedido do Bernardo (4 dez 2026): em todas as propostas, usar sempre o logótipo verdadeiro
do restaurante, no topo (navegação ou herói) e no rodapé. Procurar primeiro na foto de
perfil do Instagram ou do Facebook, no site antigo, no TheFork ou no DISH. Não desenhar
um logótipo inventado: se o restaurante não tiver nenhum, fica o nome escrito e diz-se
isso ao Bernardo.

## Skills a usar

- Ao criar ou mudar animações ao scroll (GSAP / ScrollTrigger): segue o skill `gsap-scrolltrigger`.
- Antes de publicar uma proposta nova ou muito mudada: revê-a com o skill
  `web-design-guidelines` e corrige o que encontrares, antes de correr o `otimizar.py`.

## robots.txt

O `robots.txt` deixa as propostas fora do Google mas permite as pré-visualizações nas
redes sociais. Não o abras a todos os robôs.
