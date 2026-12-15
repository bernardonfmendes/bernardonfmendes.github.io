# Chuva de sushi (demo do Focus)

Peças de sushi em 3D, feitas por código com Three.js (sem modelos nem imagens externas), a cair na secção
All You Can Eat de `focus/index.html`. Pedido do Bernardo a 15 dez 2026.

- `src/pecas.js`: as peças (nigiri de salmão e de atum, tamago, sashimi, hosomaki, uramaki com sésamo,
  gunkan com ovas, temaki), as texturas pintadas em canvas e os materiais.
- `src/chuva.js`: a cena, a luz e a queda. `iniciarChuva(palco, { pecas, parado, dprMax, largo })`.
- Para mudar: `npm install` e `npm run build` nesta pasta. Gera `focus/js/chuva.js`.

Na página, o código só carrega depois de a página abrir e quando a secção está a menos de um ecrã; só desenha
enquanto se vê; com "reduzir movimento" fica uma imagem parada; sem WebGL ou com poupança de dados fica a fotografia.
No computador cai na metade direita da secção; no telemóvel, numa faixa no topo da secção (no lugar da fotografia).
