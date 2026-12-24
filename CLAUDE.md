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

## Estatísticas (sem cookies)

O `otimizar.py` põe também o script de estatísticas da xbase antes do `</body>` (passo
`ferramentas/estatisticas_xbase.py`), com `data-site` igual ao nome da pasta, e junta ao CSP o que for
preciso. Uma proposta nova só conta visitas depois de ter a sua linha em `xbase_sites` (app xbase · Gestão,
`sql/dados-estatisticas.sql`). O `og.jpg` do site da xbase é feito à parte: se o `otimizar.py` o refizer,
repõe-no com `git checkout -- xbase/og.jpg`.

## Política de segurança (CSP)

O `otimizar.py` põe também em cada página uma política que só deixa correr os scripts que lá vêm, cada um com a sua
impressão digital (passo `ferramentas/csp_pagina.py`). Quem mudar um script à mão no `index.html` tem de voltar a
correr o `otimizar.py`; sem isso o navegador recusa o script. As páginas que carregam coisas de fora (as reservas da
UMAI no Focus, o Buk na barbearia) ou que têm `onclick` no HTML ficam sem política automática, e o script avisa:
essas precisam de uma escrita à medida, como a da `xbase/`.

## robots.txt

O `robots.txt` deixa as propostas fora do Google mas permite as pré-visualizações nas
redes sociais. Não o abras a todos os robôs.

## Selo "Powered by xbase"

Pedido do Bernardo (14 dez 2026): todas as propostas levam no rodapé o selo "Powered by xbase"
(a marca dele). O `otimizar.py` põe-no sozinho dentro do último `<footer>` (passo
`ferramentas/selo_xbase.py`): herda a cor do texto do rodapé e o símbolo leva o azul e o laranja
da marca. Fica sempre centrado na largura da página (pedido do Bernardo). Para mudar o selo, muda o `SELO` nesse ficheiro e volta a correr o `otimizar.py`. Exceção: o site da própria xbase (`xbase/`) não leva o selo; tem `<!-- xbase-sem-selo -->` no rodapé.
